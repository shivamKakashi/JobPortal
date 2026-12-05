import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { parseCsv } from '../../common/util/csv';
import { env } from '../../config/env';
import { DbService } from '../../db/db.service';
import { files, programs, studentAllowlistEntries, studentEmailImports } from '../../db/schema';
import { decodeUtf8 } from '../files/file-rules';
import { FilesService } from '../files/files.service';
import type { LearnerType } from './allowlist.service';

const POLL_MS = 3_000;
const INSERT_BATCH = 500;
const emailSchema = z.email();

type ImportRow = typeof studentEmailImports.$inferSelect;
type RowError = { row: number; email: string | null; code: string };
interface Defaults {
  programCode?: string;
  cohort?: string;
  learnerType?: LearnerType;
  batchYear?: number;
}

/**
 * Turns an uploaded allowlist CSV into allowlist entries (PRD §3.1, §8.4) and records the
 * per-row report. Existing entries are never changed; repeats count as duplicates.
 */
@Injectable()
export class ImportWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ImportWorker.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly dbs: DbService,
    private readonly files: FilesService,
  ) {}

  onApplicationBootstrap(): void {
    if (process.env.WORKERS === 'off' || env().NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), POLL_MS);
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const pending = await this.dbs.read((db) =>
        db.select().from(studentEmailImports).where(eq(studentEmailImports.status, 'PROCESSING')).limit(1),
      );
      for (const job of pending) await this.run(job);
    } catch (err) {
      this.logger.error(`Import tick failed: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  async run(job: ImportRow): Promise<void> {
    try {
      const [file] = await this.dbs.read((db) => db.select().from(files).where(eq(files.id, job.fileId)).limit(1));
      const text = file ? decodeUtf8(await this.files.readBytes(file)) : null;
      if (text === null) return this.finish(job, 'FAILED', { totalRows: 0, added: 0, duplicates: 0, invalid: 0, errors: [{ row: 0, email: null, code: 'UNREADABLE_FILE' }] });

      const { headers, rows } = parseCsv(text);
      if (!headers.includes('email')) {
        return this.finish(job, 'FAILED', { totalRows: rows.length, added: 0, duplicates: 0, invalid: 0, errors: [{ row: 1, email: null, code: 'MISSING_EMAIL_COLUMN' }] });
      }

      const defaults = job.defaults as Defaults;
      const programRows = await this.dbs.read((db) => db.select({ id: programs.id, code: programs.code }).from(programs));
      const programByCode = new Map(programRows.map((p) => [p.code.toLowerCase(), p.id]));

      const errors: RowError[] = [];
      const seen = new Set<string>();
      let duplicates = 0;
      const candidates: Array<typeof studentAllowlistEntries.$inferInsert> = [];

      rows.forEach((r, i) => {
        const rowNo = i + 2; // 1-based, after the header row
        const email = (r.email ?? '').trim().toLowerCase();
        const fail = (code: string) => errors.push({ row: rowNo, email: email || null, code });
        if (!emailSchema.safeParse(email).success) return fail('INVALID_EMAIL');
        if (seen.has(email)) return void duplicates++;
        seen.add(email);

        const rawType = (r.learnertype || defaults.learnerType || '').toUpperCase();
        const rowProgram = r.programcode ?? '';
        const learnerType = (rawType || (rowProgram || defaults.programCode ? 'ENROLLED' : 'PLACEMENT_SUPPORT')) as LearnerType;
        if (learnerType !== 'ENROLLED' && learnerType !== 'PLACEMENT_SUPPORT') return fail('INVALID_LEARNER_TYPE');

        let programId: string | null = null;
        if (learnerType === 'ENROLLED') {
          const code = rowProgram || defaults.programCode || '';
          if (!code) return fail('PROGRAM_REQUIRED');
          programId = programByCode.get(code.toLowerCase()) ?? null;
          if (!programId) return fail('UNKNOWN_PROGRAM');
        } else if (rowProgram) {
          return fail('PROGRAM_NOT_ALLOWED');
        }

        let batchYear: number | null = defaults.batchYear ?? null;
        if (r.batchyear) {
          batchYear = Number(r.batchyear);
          if (!Number.isInteger(batchYear) || batchYear < 1990 || batchYear > 2100) return fail('INVALID_BATCH_YEAR');
        }

        candidates.push({
          email,
          firstName: r.firstname || null,
          lastName: r.lastname || null,
          rollNumber: r.rollnumber || null,
          learnerType,
          programId,
          cohort: r.cohort || defaults.cohort || null,
          batchYear,
          importId: job.id,
          createdBy: job.createdBy,
        });
      });

      let added = 0;
      await this.dbs.tx(async (tx) => {
        for (let i = 0; i < candidates.length; i += INSERT_BATCH) {
          const batch = candidates.slice(i, i + INSERT_BATCH);
          const inserted = await tx
            .insert(studentAllowlistEntries)
            .values(batch)
            .onConflictDoNothing({ target: studentAllowlistEntries.email })
            .returning({ id: studentAllowlistEntries.id });
          added += inserted.length;
          duplicates += batch.length - inserted.length;
        }
        await tx
          .update(studentEmailImports)
          .set({ status: 'COMPLETED', totalRows: rows.length, added, duplicates, invalid: errors.length, errors, completedAt: new Date() })
          .where(and(eq(studentEmailImports.id, job.id), eq(studentEmailImports.status, 'PROCESSING')));
      });
    } catch (err) {
      this.logger.error(`Import ${job.id} failed: ${(err as Error).message}`);
      await this.finish(job, 'FAILED', { totalRows: 0, added: 0, duplicates: 0, invalid: 0, errors: [{ row: 0, email: null, code: 'IMPORT_FAILED' }] });
    }
  }

  private async finish(
    job: ImportRow,
    status: 'COMPLETED' | 'FAILED',
    counts: { totalRows: number; added: number; duplicates: number; invalid: number; errors: RowError[] },
  ): Promise<void> {
    await this.dbs.tx((tx) =>
      tx
        .update(studentEmailImports)
        .set({ status, ...counts, completedAt: new Date() })
        .where(and(eq(studentEmailImports.id, job.id), inArray(studentEmailImports.status, ['PROCESSING']))),
    );
  }
}

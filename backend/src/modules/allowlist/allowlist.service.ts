import { Injectable } from '@nestjs/common';
import { and, eq, ilike, or, SQL, sql } from 'drizzle-orm';
import type { Response } from 'express';
import type { Actor } from '../../common/context/request-context';
import { audit } from '../../common/audit/audit';
import { AppError } from '../../common/errors/app-error';
import { Keyset } from '../../common/http/paging';
import { PasswordService } from '../../common/security/password.service';
import { DbService, Queryable } from '../../db/db.service';
import {
  learnerType,
  programs,
  studentAllowlistEntries,
  studentEmailImports,
  studentPreferences,
  studentProfiles,
  users,
} from '../../db/schema';
import { OneTimeTokenService } from '../auth/one-time-token.service';
import { SessionService } from '../auth/session.service';
import { EmailService } from '../email/email.service';
import { FilesService } from '../files/files.service';

export type LearnerType = (typeof learnerType.enumValues)[number];
type Entry = typeof studentAllowlistEntries.$inferSelect;

export interface LearnerFields {
  learnerType: LearnerType;
  programId: string | null;
  cohort: string | null;
  batchYear: number | null;
}

/** PRD §3.6: ENROLLED needs a program; PLACEMENT_SUPPORT has none. */
export function assertLearnerConsistency(f: Pick<LearnerFields, 'learnerType' | 'programId'>): void {
  if (f.learnerType === 'ENROLLED' && !f.programId) {
    throw AppError.validation([{ field: 'programId', code: 'PROGRAM_REQUIRED', message: 'ENROLLED learners need a program' }]);
  }
  if (f.learnerType === 'PLACEMENT_SUPPORT' && f.programId) {
    throw AppError.validation([
      { field: 'programId', code: 'PROGRAM_NOT_ALLOWED', message: 'PLACEMENT_SUPPORT learners have no program' },
    ]);
  }
}

function entryView(e: Entry, programCode?: string | null) {
  return {
    entryId: e.id,
    email: e.email,
    firstName: e.firstName,
    lastName: e.lastName,
    rollNumber: e.rollNumber,
    learnerType: e.learnerType,
    programId: e.programId,
    programCode: programCode ?? null,
    cohort: e.cohort,
    batchYear: e.batchYear,
    status: e.status,
    importId: e.importId,
    claimedAt: e.claimedAt,
    revokedAt: e.revokedAt,
    createdAt: e.createdAt,
  };
}

@Injectable()
export class AllowlistService {
  constructor(
    private readonly dbs: DbService,
    private readonly tokens: OneTimeTokenService,
    private readonly sessions: SessionService,
    private readonly passwords: PasswordService,
    private readonly email: EmailService,
    private readonly files: FilesService,
  ) {}

  // ───────────── student signup (PRD §3.1, §8.1) ─────────────

  /** Always resolves the same way so nobody can probe the allowlist. */
  async requestRegistration(email: string): Promise<void> {
    await this.dbs.tx(async (tx) => {
      const [entry] = await tx.select().from(studentAllowlistEntries).where(eq(studentAllowlistEntries.email, email)).limit(1);
      const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      if (user || entry?.status === 'CLAIMED') {
        await this.email.enqueue(tx, { to: email, userId: user?.id ?? null, category: 'SECURITY', template: 'student_already_registered' });
        return;
      }
      if (entry?.status !== 'AVAILABLE') return;
      const { token } = await this.tokens.issue(tx, { purpose: 'STUDENT_REGISTRATION', email, payload: { entryId: entry.id } });
      await this.email.enqueue(tx, {
        to: email,
        category: 'SECURITY',
        template: 'student_registration',
        payload: { token, firstName: entry.firstName },
      });
    });
  }

  async describeRegistration(token: string) {
    const row = await this.dbs.read((db) => this.tokens.peek(db, 'STUDENT_REGISTRATION', token));
    const [entry] = await this.dbs.read((db) =>
      db.select().from(studentAllowlistEntries).where(eq(studentAllowlistEntries.email, row.email)).limit(1),
    );
    if (!entry || entry.status !== 'AVAILABLE') throw new AppError('LINK_EXPIRED');
    return { email: entry.email, firstName: entry.firstName, lastName: entry.lastName, expiresAt: row.expiresAt };
  }

  async completeRegistration(
    input: { token: string; password: string; firstName: string; lastName: string },
    res: Response,
  ) {
    await this.passwords.assertAcceptable(input.password);
    const passwordHash = await this.passwords.hash(input.password);
    return this.dbs.tx(async (tx) => {
      const row = await this.tokens.consume(tx, 'STUDENT_REGISTRATION', input.token);
      const [entry] = await tx
        .select()
        .from(studentAllowlistEntries)
        .where(eq(studentAllowlistEntries.email, row.email))
        .for('update')
        .limit(1);
      const [existing] = await tx.select({ id: users.id }).from(users).where(eq(users.email, row.email)).limit(1);
      if (!entry || entry.status !== 'AVAILABLE' || existing) throw new AppError('ALLOWLIST_UNAVAILABLE');

      const now = new Date();
      const [user] = await tx
        .insert(users)
        .values({
          email: entry.email,
          passwordHash,
          role: 'STUDENT',
          status: 'ACTIVE',
          name: `${input.firstName} ${input.lastName}`.trim(),
          emailVerifiedAt: now,
          passwordChangedAt: now,
          lastLoginAt: now,
        })
        .returning();
      await tx.insert(studentProfiles).values({
        userId: user.id,
        firstName: input.firstName,
        lastName: input.lastName,
        learnerType: entry.learnerType,
        programId: entry.programId,
        cohort: entry.cohort,
        batchYear: entry.batchYear,
      });
      await tx.insert(studentPreferences).values({ userId: user.id });
      await tx
        .update(studentAllowlistEntries)
        .set({ status: 'CLAIMED', claimedByUserId: user.id, claimedAt: now })
        .where(eq(studentAllowlistEntries.id, entry.id));
      return this.sessions.start(tx, user, res);
    });
  }

  // ───────────── allowlist (PRD §7.2, §8.4) ─────────────

  async listAllowlist(q: {
    status?: Entry['status'];
    learnerType?: LearnerType;
    programId?: string;
    cohort?: string;
    batchYear?: number;
    query?: string;
    limit: number;
    cursor?: string;
  }) {
    const ks = new Keyset(studentAllowlistEntries.createdAt, studentAllowlistEntries.id, q.cursor);
    const filters: Array<SQL | undefined> = [
      ks.where(),
      q.status ? eq(studentAllowlistEntries.status, q.status) : undefined,
      q.learnerType ? eq(studentAllowlistEntries.learnerType, q.learnerType) : undefined,
      q.programId ? eq(studentAllowlistEntries.programId, q.programId) : undefined,
      q.cohort ? eq(studentAllowlistEntries.cohort, q.cohort) : undefined,
      q.batchYear !== undefined ? eq(studentAllowlistEntries.batchYear, q.batchYear) : undefined,
      q.query
        ? or(
            ilike(studentAllowlistEntries.email, `%${q.query}%`),
            ilike(sql`coalesce(${studentAllowlistEntries.firstName}, '') || ' ' || coalesce(${studentAllowlistEntries.lastName}, '')`, `%${q.query}%`),
            ilike(studentAllowlistEntries.rollNumber, `%${q.query}%`),
          )
        : undefined,
    ];
    const rows = await this.dbs.read((db) =>
      db
        .select({ entry: studentAllowlistEntries, programCode: programs.code })
        .from(studentAllowlistEntries)
        .leftJoin(programs, eq(programs.id, studentAllowlistEntries.programId))
        .where(and(...filters))
        .orderBy(...ks.orderBy())
        .limit(q.limit + 1),
    );
    return ks
      .page(rows, q.limit, (r) => ({ v: r.entry.createdAt, id: r.entry.id }))
      .map((r) => entryView(r.entry, r.programCode));
  }

  /** P1: add one email by hand. */
  async addEntry(
    actor: Actor,
    input: { email: string; firstName?: string; lastName?: string; rollNumber?: string } & Partial<LearnerFields> & {
        programCode?: string;
      },
  ) {
    return this.dbs.tx(async (tx) => {
      const programId = input.programCode ? await this.programIdByCode(tx, input.programCode) : (input.programId ?? null);
      const fields = {
        learnerType: input.learnerType ?? (programId ? 'ENROLLED' : 'PLACEMENT_SUPPORT'),
        programId,
      } as const;
      assertLearnerConsistency(fields);
      const [entry] = await tx
        .insert(studentAllowlistEntries)
        .values({
          email: input.email,
          firstName: input.firstName ?? null,
          lastName: input.lastName ?? null,
          rollNumber: input.rollNumber ?? null,
          ...fields,
          cohort: input.cohort ?? null,
          batchYear: input.batchYear ?? null,
          createdBy: actor.userId,
        })
        .onConflictDoNothing({ target: studentAllowlistEntries.email })
        .returning();
      if (!entry) throw new AppError('CONFLICT', 'This email is already on the allowlist');
      return entryView(entry, input.programCode ?? null);
    });
  }

  async revokeEntry(actor: Actor, entryId: string) {
    return this.dbs.tx(async (tx) => {
      const [entry] = await tx
        .update(studentAllowlistEntries)
        .set({ status: 'REVOKED', revokedAt: new Date(), revokedBy: actor.userId })
        .where(and(eq(studentAllowlistEntries.id, entryId), eq(studentAllowlistEntries.status, 'AVAILABLE')))
        .returning();
      if (entry) return entryView(entry);
      const [exists] = await tx.select().from(studentAllowlistEntries).where(eq(studentAllowlistEntries.id, entryId)).limit(1);
      if (!exists) throw new AppError('NOT_FOUND', 'Allowlist entry not found');
      throw new AppError('INVALID_TRANSITION', `Only AVAILABLE entries can be revoked (this one is ${exists.status})`);
    });
  }

  // ───────────── CSV imports ─────────────

  async startImport(
    actor: Actor,
    input: { fileId: string; programCode?: string; cohort?: string; learnerType?: LearnerType; batchYear?: number },
  ) {
    return this.dbs.tx(async (tx) => {
      await this.files.requireUsable(tx, actor.userId, input.fileId, 'ALLOWLIST_CSV');
      if (input.programCode) await this.programIdByCode(tx, input.programCode);
      const { fileId, ...defaults } = input;
      const [row] = await tx.insert(studentEmailImports).values({ fileId, defaults, createdBy: actor.userId }).returning();
      return { importId: row.id, status: row.status };
    });
  }

  async getImport(importId: string) {
    const [row] = await this.dbs.read((db) => db.select().from(studentEmailImports).where(eq(studentEmailImports.id, importId)).limit(1));
    if (!row) throw new AppError('NOT_FOUND', 'Import not found');
    return {
      importId: row.id,
      status: row.status,
      fileId: row.fileId,
      defaults: row.defaults,
      totalRows: row.totalRows,
      added: row.added,
      duplicates: row.duplicates,
      invalid: row.invalid,
      errors: row.errors,
      createdAt: row.createdAt,
      completedAt: row.completedAt,
    };
  }

  // ───────────── programs ─────────────

  listPrograms(status?: 'ACTIVE' | 'COMPLETED') {
    return this.dbs.read((db) =>
      db
        .select({ programId: programs.id, code: programs.code, name: programs.name, status: programs.status })
        .from(programs)
        .where(status ? eq(programs.status, status) : undefined)
        .orderBy(programs.code),
    );
  }

  async createProgram(actor: Actor, input: { code: string; name: string }) {
    const [row] = await this.dbs.tx((tx) =>
      tx.insert(programs).values({ code: input.code, name: input.name, createdBy: actor.userId }).returning(),
    );
    return { programId: row.id, code: row.code, name: row.name, status: row.status };
  }

  async updateProgram(programId: string, input: { name?: string; status?: 'ACTIVE' | 'COMPLETED' }) {
    const [row] = Object.keys(input).length
      ? await this.dbs.tx((tx) => tx.update(programs).set(input).where(eq(programs.id, programId)).returning())
      : await this.dbs.read((db) => db.select().from(programs).where(eq(programs.id, programId)).limit(1));
    if (!row) throw new AppError('NOT_FOUND', 'Program not found');
    return { programId: row.id, code: row.code, name: row.name, status: row.status };
  }

  async programIdByCode(q: Queryable, code: string): Promise<string> {
    const [p] = await q.select({ id: programs.id }).from(programs).where(eq(programs.code, code)).limit(1);
    if (!p) throw AppError.validation([{ field: 'programCode', code: 'UNKNOWN_PROGRAM', message: `No program with code ${code}` }]);
    return p.id;
  }

  // ───────────── student accounts (P1) ─────────────

  async setStudentActive(actor: Actor, userId: string, active: boolean, reason?: string) {
    return this.dbs.tx(async (tx) => {
      const [student] = await tx
        .select()
        .from(users)
        .where(and(eq(users.id, userId), eq(users.role, 'STUDENT')))
        .for('update')
        .limit(1);
      if (!student) throw new AppError('NOT_FOUND', 'Student not found');
      const target = active ? 'ACTIVE' : 'DEACTIVATED';
      if (student.status === target || (active && student.status !== 'DEACTIVATED')) {
        throw new AppError('INVALID_TRANSITION', `Student is ${student.status}`);
      }
      await tx
        .update(users)
        .set({ status: target, deactivatedAt: active ? null : new Date() })
        .where(eq(users.id, userId));
      if (!active) await this.sessions.revokeSessions(tx, userId, 'DEACTIVATED');
      await audit(tx, actor, {
        action: active ? 'student_reactivated' : 'student_deactivated',
        targetType: 'users',
        targetId: userId,
        reason,
      });
      return { userId, status: target };
    });
  }

  async updateEnrollment(userId: string, input: Partial<LearnerFields> & { programCode?: string }) {
    return this.dbs.tx(async (tx) => {
      const [profile] = await tx.select().from(studentProfiles).where(eq(studentProfiles.userId, userId)).for('update').limit(1);
      if (!profile) throw new AppError('NOT_FOUND', 'Student not found');
      const programId =
        input.programCode !== undefined ? await this.programIdByCode(tx, input.programCode) : input.programId !== undefined ? input.programId : profile.programId;
      const next = {
        learnerType: input.learnerType ?? profile.learnerType,
        programId: input.learnerType === 'PLACEMENT_SUPPORT' && input.programId === undefined && input.programCode === undefined ? null : programId,
        cohort: input.cohort !== undefined ? input.cohort : profile.cohort,
        batchYear: input.batchYear !== undefined ? input.batchYear : profile.batchYear,
      };
      assertLearnerConsistency(next);
      await tx
        .update(studentProfiles)
        .set({ ...next, version: sql`${studentProfiles.version} + 1` })
        .where(eq(studentProfiles.userId, userId));
      return { userId, ...next };
    });
  }
}

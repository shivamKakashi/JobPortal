import { Inject, Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { env } from '../../config/env';
import { DbService } from '../../db/db.service';
import { files } from '../../db/schema';
import { NotificationsService } from '../notifications/notifications.service';
import { CSV, decodeUtf8, detectContentType, DOCX, FILE_RULES, SVG, unsafeSvgReason } from './file-rules';
import type { FileRow } from './files.service';
import { OBJECT_STORAGE, ObjectStorage } from './storage';
import { VIRUS_SCANNER, VirusScanner } from './virus-scanner';

const POLL_MS = 2_000;
const BATCH = 5;
/** Give up on a file whose scan keeps failing (scanner down) after this long. */
const SCAN_GIVE_UP_MS = 15 * 60_000;

/**
 * Checks each uploaded file's real type (magic bytes), then virus-scans it (PRD §8.7).
 * READY + CLEAN files become usable; anything else is REJECTED, deleted from storage and
 * the uploader is told (PRD §5.4 "File rejected by virus scan").
 */
@Injectable()
export class FileScanWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(FileScanWorker.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly dbs: DbService,
    private readonly notifications: NotificationsService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    @Inject(VIRUS_SCANNER) private readonly scanner: VirusScanner,
  ) {}

  onApplicationBootstrap(): void {
    if (process.env.WORKERS === 'off' || env().NODE_ENV === 'test') return;
    if (this.scanner.name === 'none') {
      this.logger.warn('VIRUS_SCANNER=none: uploads are type-checked but not malware-scanned');
    }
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
        db.select().from(files).where(eq(files.status, 'PENDING')).orderBy(asc(files.uploadedAt)).limit(BATCH),
      );
      for (const file of pending) await this.process(file);
    } catch (err) {
      this.logger.error(`File scan tick failed: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  async process(file: FileRow): Promise<void> {
    let bytes: Buffer;
    try {
      bytes = await this.storage.get(file.storageKey);
    } catch (err) {
      return this.retryOrFail(file, `Could not read upload: ${(err as Error).message}`);
    }

    const typeProblem = this.checkType(file, bytes);
    if (typeProblem) return this.reject(file, typeProblem.reason, 'CLEAN', typeProblem.detected);

    let result;
    try {
      result = await this.scanner.scan(bytes);
    } catch (err) {
      return this.retryOrFail(file, `Virus scanner unavailable: ${(err as Error).message}`);
    }
    if (result.status === 'INFECTED') return this.reject(file, `Malware detected (${result.signature})`, 'INFECTED');

    await this.dbs.tx(async (tx) => {
      const [done] = await tx
        .update(files)
        .set({
          status: 'READY',
          virusScanStatus: 'CLEAN',
          detectedContentType: detectContentType(bytes),
          scannedAt: new Date(),
        })
        .where(and(eq(files.id, file.id), eq(files.status, 'PENDING')))
        .returning({ id: files.id });
      if (!done) return;
      await this.notifications.notify(tx, {
        userIds: [file.ownerUserId],
        type: 'FILE_READY',
        title: 'File ready',
        body: `${file.filename} passed the security checks.`,
        data: { fileId: file.id, purpose: file.purpose },
        email: false,
      });
    });
  }

  private checkType(file: FileRow, bytes: Buffer): { reason: string; detected: string | null } | null {
    const rule = FILE_RULES[file.purpose];
    if (bytes.length > rule.maxBytes) return { reason: 'File is larger than allowed', detected: null };
    const detected = detectContentType(bytes);
    if (!detected || !rule.types.includes(detected)) {
      return { reason: `File content is not an allowed type (${rule.types.join(', ')})`, detected };
    }
    // A text file passes as CSV; only accept that when CSV was expected, and an SVG only when SVG was declared.
    if ((detected === CSV || detected === SVG || detected === DOCX) && detected !== file.declaredContentType) {
      return { reason: `File content (${detected}) does not match ${file.declaredContentType}`, detected };
    }
    if (detected === SVG) {
      const unsafe = unsafeSvgReason(decodeUtf8(bytes) ?? '');
      if (unsafe) return { reason: unsafe, detected };
    }
    return null;
  }

  private async reject(
    file: FileRow,
    reason: string,
    scan: 'CLEAN' | 'INFECTED' | 'ERROR',
    detected: string | null = null,
  ): Promise<void> {
    await this.dbs.tx(async (tx) => {
      const [done] = await tx
        .update(files)
        .set({ status: 'REJECTED', virusScanStatus: scan, rejectedReason: reason, detectedContentType: detected, scannedAt: new Date() })
        .where(and(eq(files.id, file.id), eq(files.status, 'PENDING')))
        .returning({ id: files.id });
      if (!done) return;
      await this.notifications.notify(tx, {
        userIds: [file.ownerUserId],
        type: 'FILE_REJECTED',
        title: 'File rejected',
        body: `${file.filename} was rejected: ${reason}. Please upload a different file.`,
        data: { fileId: file.id, purpose: file.purpose, reason },
      });
    });
    await this.storage.delete(file.storageKey).catch(() => undefined);
  }

  private async retryOrFail(file: FileRow, message: string): Promise<void> {
    const age = Date.now() - (file.uploadedAt ?? file.createdAt).getTime();
    if (age > SCAN_GIVE_UP_MS) return this.reject(file, 'File could not be scanned; please upload it again', 'ERROR');
    this.logger.warn(`${file.id}: ${message}; will retry`);
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Actor } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { isStaff } from '../../common/security/company-access.service';
import { DbService, Queryable } from '../../db/db.service';
import {
  applications,
  companies,
  companyMemberships,
  files,
  studentProfiles,
  studentResumes,
  users,
} from '../../db/schema';
import { FILE_RULES, FilePurpose, sanitizeFilename } from './file-rules';
import { OBJECT_STORAGE, ObjectStorage } from './storage';

export type FileRow = typeof files.$inferSelect;

const UPLOAD_URL_TTL_SECONDS = 15 * 60;
const DOWNLOAD_URL_TTL_SECONDS = 5 * 60;
const INLINE_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

export function fileView(f: FileRow) {
  return {
    fileId: f.id,
    purpose: f.purpose,
    filename: f.filename,
    contentType: f.detectedContentType ?? f.declaredContentType,
    sizeBytes: f.sizeBytes,
    status: f.status === 'AWAITING_UPLOAD' ? 'PENDING' : f.status,
    virusScanStatus: f.virusScanStatus,
    rejectedReason: f.rejectedReason,
    createdAt: f.createdAt,
  };
}

@Injectable()
export class FilesService {
  constructor(
    private readonly dbs: DbService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  async initUpload(actor: Actor, input: { purpose: FilePurpose; filename: string; contentType: string; sizeBytes: number }) {
    const rule = FILE_RULES[input.purpose];
    if (!rule.uploaders.includes(actor.role)) throw new AppError('FORBIDDEN', `Your role cannot upload ${input.purpose}`);
    const contentType = input.contentType.toLowerCase().split(';')[0].trim();
    const errors = [];
    if (!rule.types.includes(contentType)) {
      errors.push({ field: 'contentType', code: 'UNSUPPORTED_TYPE', message: `Allowed: ${rule.types.join(', ')}` });
    }
    if (input.sizeBytes > rule.maxBytes) {
      errors.push({ field: 'sizeBytes', code: 'TOO_LARGE', message: `At most ${rule.maxBytes} bytes` });
    }
    if (errors.length) throw AppError.validation(errors);

    const id = randomUUID();
    const storageKey = `${input.purpose.toLowerCase()}/${actor.userId}/${id}`;
    await this.dbs.tx((tx) =>
      tx.insert(files).values({
        id,
        ownerUserId: actor.userId,
        purpose: input.purpose,
        filename: sanitizeFilename(input.filename),
        declaredContentType: contentType,
        sizeBytes: input.sizeBytes,
        storageKey,
      }),
    );
    const put = await this.storage.presignPut(storageKey, contentType, UPLOAD_URL_TTL_SECONDS);
    return {
      fileId: id,
      uploadUrl: put.url,
      method: 'PUT',
      headers: put.headers,
      expiresAt: new Date(Date.now() + UPLOAD_URL_TTL_SECONDS * 1000),
    };
  }

  /** Phase two: the bytes are in storage; check the size now, type and malware in the scan worker. */
  async complete(actor: Actor, fileId: string) {
    const file = await this.ownFile(actor, fileId);
    if (file.status !== 'AWAITING_UPLOAD') return { status: fileView(file).status, virusScanStatus: file.virusScanStatus };

    const size = await this.storage.size(file.storageKey);
    if (size === null) throw new AppError('FILE_SCAN_PENDING', 'Upload the file to uploadUrl before completing');
    const rule = FILE_RULES[file.purpose];
    const tooBig = size > rule.maxBytes;
    const mismatch = size !== file.sizeBytes;

    const [updated] = await this.dbs.tx((tx) =>
      tx
        .update(files)
        .set(
          tooBig || mismatch
            ? {
                status: 'REJECTED',
                sizeBytes: size,
                uploadedAt: new Date(),
                rejectedReason: tooBig ? 'File is larger than allowed' : 'Uploaded size does not match sizeBytes',
              }
            : { status: 'PENDING', uploadedAt: new Date() },
        )
        .where(and(eq(files.id, file.id), eq(files.status, 'AWAITING_UPLOAD')))
        .returning(),
    );
    if (updated?.status === 'REJECTED') await this.storage.delete(file.storageKey).catch(() => undefined);
    const row = updated ?? file;
    return { status: fileView(row).status, virusScanStatus: row.virusScanStatus };
  }

  async get(actor: Actor, fileId: string) {
    const file = await this.findVisibleMeta(actor, fileId);
    return fileView(file);
  }

  /**
   * `inline` asks for a link the browser opens in its viewer. Only PDFs and raster images get one;
   * anything else (DOCX, SVG, CSV) is always served as a download.
   */
  async download(actor: Actor, fileId: string, inline = false) {
    const file = await this.dbs.read((db) => this.find(db, fileId));
    if (!file || !(await this.canDownload(actor, file))) throw new AppError('NOT_FOUND', 'File not found');
    assertServable(file);
    const contentType = file.detectedContentType ?? file.declaredContentType;
    const viewable = inline && INLINE_TYPES.has(contentType);
    const url = await this.storage.presignGet(file.storageKey, {
      filename: file.filename,
      contentType,
      expiresSeconds: DOWNLOAD_URL_TTL_SECONDS,
      inline: viewable,
    });
    return { url, inline: viewable, expiresAt: new Date(Date.now() + DOWNLOAD_URL_TTL_SECONDS * 1000) };
  }

  async remove(actor: Actor, fileId: string): Promise<void> {
    const file = await this.ownFile(actor, fileId);
    await this.dbs.tx(async (tx) => {
      const [usedByApplication] = await tx
        .select({ id: applications.id })
        .from(applications)
        .where(eq(applications.resumeFileId, file.id))
        .limit(1);
      const [usedAsResume] = await tx
        .select({ id: studentResumes.id })
        .from(studentResumes)
        .where(and(eq(studentResumes.fileId, file.id), isNull(studentResumes.deletedAt)))
        .limit(1);
      if (usedByApplication || usedAsResume) {
        throw new AppError('RESUME_IN_USE', 'Delete the resume first; files used by applications are kept');
      }
      const [photoOf] = await tx
        .select({ userId: studentProfiles.userId })
        .from(studentProfiles)
        .where(eq(studentProfiles.profilePhotoFileId, file.id))
        .limit(1);
      if (photoOf) await tx.update(studentProfiles).set({ profilePhotoFileId: null }).where(eq(studentProfiles.userId, photoOf.userId));
      await tx.update(companies).set({ logoFileId: null }).where(eq(companies.logoFileId, file.id));
      await tx.update(files).set({ deletedAt: new Date() }).where(eq(files.id, file.id));
    });
    await this.storage.delete(file.storageKey).catch(() => undefined);
  }

  /** For other modules: a READY + CLEAN file owned by the user, for the expected purpose. */
  async requireUsable(q: Queryable, ownerUserId: string, fileId: string, purpose: FilePurpose): Promise<FileRow> {
    const file = await this.find(q, fileId);
    if (!file || file.ownerUserId !== ownerUserId) throw new AppError('NOT_FOUND', 'File not found');
    if (file.purpose !== purpose) throw new AppError('FILE_PURPOSE_MISMATCH', `File was uploaded as ${file.purpose}`);
    assertServable(file);
    return file;
  }

  async find(q: Queryable, fileId: string): Promise<FileRow | undefined> {
    const [file] = await q
      .select()
      .from(files)
      .where(and(eq(files.id, fileId), isNull(files.deletedAt)))
      .limit(1);
    return file;
  }

  readBytes(file: FileRow): Promise<Buffer> {
    return this.storage.get(file.storageKey);
  }

  private async ownFile(actor: Actor, fileId: string): Promise<FileRow> {
    const file = await this.dbs.read((db) => this.find(db, fileId));
    if (!file || file.ownerUserId !== actor.userId) throw new AppError('NOT_FOUND', 'File not found');
    return file;
  }

  private async findVisibleMeta(actor: Actor, fileId: string): Promise<FileRow> {
    const file = await this.dbs.read((db) => this.find(db, fileId));
    if (!file) throw new AppError('NOT_FOUND', 'File not found');
    if (file.ownerUserId === actor.userId) return file;
    if (file.purpose === 'ALLOWLIST_CSV' && isStaff(actor)) return file;
    throw new AppError('NOT_FOUND', 'File not found');
  }

  /** PRD §8.7 "Who can download". */
  private async canDownload(actor: Actor, file: FileRow): Promise<boolean> {
    if (file.ownerUserId === actor.userId) return true;
    switch (file.purpose) {
      case 'COMPANY_LOGO':
        return true;
      case 'ALLOWLIST_CSV':
        return isStaff(actor);
      case 'PROFILE_PHOTO':
        return isStaff(actor) || (actor.role === 'COMPANY_USER' && (await this.hasActiveMembership(actor.userId)));
      case 'RESUME':
        if (actor.role !== 'COMPANY_USER') return false;
        return (await this.companyHasApplicationWith(actor.userId, file.id)) || (await this.isDiscoverableCurrentResume(actor.userId, file.id));
    }
  }

  private async hasActiveMembership(userId: string): Promise<boolean> {
    const [row] = await this.dbs.read((db) =>
      db
        .select({ id: companyMemberships.id })
        .from(companyMemberships)
        .where(and(eq(companyMemberships.userId, userId), eq(companyMemberships.status, 'ACTIVE')))
        .limit(1),
    );
    return !!row;
  }

  private async companyHasApplicationWith(userId: string, fileId: string): Promise<boolean> {
    const [row] = await this.dbs.read((db) =>
      db
        .select({ id: applications.id })
        .from(applications)
        .innerJoin(
          companyMemberships,
          and(
            eq(companyMemberships.companyId, applications.companyId),
            eq(companyMemberships.userId, userId),
            eq(companyMemberships.status, 'ACTIVE'),
          ),
        )
        .where(eq(applications.resumeFileId, fileId))
        .limit(1),
    );
    return !!row;
  }

  /** Talent search viewers: an ACTIVE company's member may open a discoverable student's current resume. */
  private async isDiscoverableCurrentResume(userId: string, fileId: string): Promise<boolean> {
    const [row] = await this.dbs.read((db) =>
      db
        .select({ id: studentResumes.id })
        .from(studentResumes)
        .innerJoin(studentProfiles, eq(studentProfiles.currentResumeId, studentResumes.id))
        .innerJoin(users, eq(users.id, studentProfiles.userId))
        .where(
          and(
            eq(studentResumes.fileId, fileId),
            isNull(studentResumes.deletedAt),
            eq(studentProfiles.discoverable, true),
            eq(users.status, 'ACTIVE'),
            sql`exists (select 1 from ${companyMemberships} m join ${companies} c on c.id = m.company_id
                        where m.user_id = ${userId} and m.status = 'ACTIVE' and c.status = 'ACTIVE')`,
          ),
        )
        .limit(1),
    );
    return !!row;
  }
}

/** Nothing is served or attached until it is READY and CLEAN (PRD §8.7). */
export function assertServable(file: FileRow): void {
  if (file.status === 'REJECTED') throw new AppError('FILE_REJECTED', file.rejectedReason ?? 'File was rejected');
  if (file.status !== 'READY' || file.virusScanStatus !== 'CLEAN') throw new AppError('FILE_SCAN_PENDING');
}

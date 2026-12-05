import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { env } from '../../config/env';

export const OBJECT_STORAGE = Symbol('OBJECT_STORAGE');

export interface PresignedPut {
  url: string;
  headers: Record<string, string>;
}

/** Private object storage. Browsers only ever get short-lived signed URLs (PRD §8.7). */
export interface ObjectStorage {
  presignPut(key: string, contentType: string, expiresSeconds: number): Promise<PresignedPut>;
  /** `inline` lets the browser show the file (its PDF viewer) instead of saving it. */
  presignGet(key: string, opts: GetOptions): Promise<string>;
  /** Size in bytes, or null when nothing was uploaded under the key. */
  size(key: string): Promise<number | null>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
}

export interface GetOptions {
  filename: string;
  contentType: string;
  expiresSeconds: number;
  inline?: boolean;
}

const disposition = (filename: string, inline = false) =>
  `${inline ? 'inline' : 'attachment'}; filename="${filename.replace(/["\\\r\n]/g, '_')}"`;

/** Cloudflare R2 through its S3-compatible API. */
export class R2Storage implements ObjectStorage {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor() {
    const cfg = env();
    this.bucket = cfg.R2_BUCKET!;
    this.client = new S3Client({
      region: 'auto',
      endpoint: `https://${cfg.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: cfg.R2_ACCESS_KEY_ID!, secretAccessKey: cfg.R2_SECRET_ACCESS_KEY! },
    });
  }

  async presignPut(key: string, contentType: string, expiresSeconds: number): Promise<PresignedPut> {
    const url = await getSignedUrl(
      this.client,
      new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: contentType }),
      { expiresIn: expiresSeconds },
    );
    return { url, headers: { 'Content-Type': contentType } };
  }

  presignGet(key: string, opts: GetOptions): Promise<string> {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseContentDisposition: disposition(opts.filename, opts.inline),
        ResponseContentType: opts.contentType,
      }),
      { expiresIn: opts.expiresSeconds },
    );
  }

  async size(key: string): Promise<number | null> {
    try {
      const head = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return head.ContentLength ?? 0;
    } catch (err) {
      const status = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (status === 404) return null;
      throw err;
    }
  }

  async get(key: string): Promise<Buffer> {
    const out = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    return Buffer.from(await out.Body!.transformToByteArray());
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}

/**
 * Development and test storage: bytes on local disk, signed URLs served by this API at
 * /api/v1/storage/local (see LocalStorageController). Same two-phase flow as R2.
 */
export class LocalStorage implements ObjectStorage {
  readonly root: string;

  constructor() {
    this.root = resolve(env().LOCAL_STORAGE_DIR);
  }

  private baseUrl(): string {
    const cfg = env();
    return `${(cfg.API_PUBLIC_URL ?? `http://localhost:${cfg.PORT}`).replace(/\/$/, '')}/api/v1/storage/local`;
  }

  /** Signature over op, key, expiry and (for downloads) the response headers. */
  sign(parts: string[]): string {
    return createHmac('sha256', env().CURSOR_SECRET).update(parts.join('\n')).digest('base64url');
  }

  verify(parts: string[], sig: string): boolean {
    const expected = Buffer.from(this.sign(parts));
    const given = Buffer.from(sig ?? '');
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  pathFor(key: string): string {
    const full = resolve(this.root, key);
    if (!full.startsWith(this.root + sep)) throw new Error('Invalid storage key');
    return full;
  }

  async presignPut(key: string, contentType: string, expiresSeconds: number): Promise<PresignedPut> {
    const exp = String(Math.floor(Date.now() / 1000) + expiresSeconds);
    const sig = this.sign(['PUT', key, exp, contentType]);
    const qs = new URLSearchParams({ op: 'PUT', key, exp, sig });
    return { url: `${this.baseUrl()}?${qs}`, headers: { 'Content-Type': contentType } };
  }

  async presignGet(key: string, opts: GetOptions): Promise<string> {
    const exp = String(Math.floor(Date.now() / 1000) + opts.expiresSeconds);
    const d = opts.inline ? 'inline' : 'attachment';
    const sig = this.sign(['GET', key, exp, opts.filename, opts.contentType, d]);
    const qs = new URLSearchParams({ op: 'GET', key, exp, fn: opts.filename, ct: opts.contentType, d, sig });
    return `${this.baseUrl()}?${qs}`;
  }

  async size(key: string): Promise<number | null> {
    try {
      return (await stat(this.pathFor(key))).size;
    } catch {
      return null;
    }
  }

  get(key: string): Promise<Buffer> {
    return readFile(this.pathFor(key));
  }

  async write(key: string, bytes: Buffer): Promise<void> {
    const path = this.pathFor(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
  }

  async delete(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true });
  }

  static disposition = disposition;
}

export function createStorage(): ObjectStorage {
  return env().STORAGE_PROVIDER === 'r2' ? new R2Storage() : new LocalStorage();
}

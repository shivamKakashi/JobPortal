import { Controller, Get, Inject, Put, Query, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AppError } from '../../common/errors/app-error';
import { Public } from '../../common/security/decorators';
import { LocalStorage, OBJECT_STORAGE, ObjectStorage } from './storage';

const MAX_BYTES = 11 * 1024 * 1024;

/**
 * Stands in for R2's signed URLs when STORAGE_PROVIDER=local. The query string carries an
 * HMAC over the operation, key and expiry, exactly like a presigned URL.
 */
@ApiExcludeController()
@Public()
@Controller('storage/local')
export class LocalStorageController {
  constructor(@Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage) {}

  private local(): LocalStorage {
    if (!(this.storage instanceof LocalStorage)) throw new AppError('NOT_FOUND');
    return this.storage;
  }

  private checkExpiry(exp: string): void {
    if (!/^\d+$/.test(exp ?? '') || Number(exp) < Date.now() / 1000) throw new AppError('LINK_EXPIRED');
  }

  @Put()
  async put(@Query() q: Record<string, string>, @Req() req: Request, @Res() res: Response): Promise<void> {
    const local = this.local();
    this.checkExpiry(q.exp);
    const contentType = (req.header('content-type') ?? '').split(';')[0].trim();
    if (q.op !== 'PUT' || !local.verify(['PUT', q.key, q.exp, contentType], q.sig)) throw new AppError('FORBIDDEN');

    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      size += (chunk as Buffer).length;
      if (size > MAX_BYTES) throw new AppError('FILE_REJECTED', 'File is too large');
      chunks.push(chunk as Buffer);
    }
    await local.write(q.key, Buffer.concat(chunks));
    res.status(200).end();
  }

  @Get()
  async get(@Query() q: Record<string, string>, @Res() res: Response): Promise<void> {
    const local = this.local();
    this.checkExpiry(q.exp);
    if (q.op !== 'GET' || !local.verify(['GET', q.key, q.exp, q.fn, q.ct, q.d], q.sig)) throw new AppError('FORBIDDEN');
    const bytes = await local.get(q.key).catch(() => {
      throw new AppError('NOT_FOUND');
    });
    const inline = q.d === 'inline';
    res.setHeader('Content-Type', q.ct);
    res.setHeader('Content-Disposition', LocalStorage.disposition(q.fn, inline));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // helmet's API CSP would stop the browser's PDF viewer; R2 sends none either.
    if (inline) res.removeHeader('Content-Security-Policy');
    // helmet's default same-origin CORP stops the frontend (another port) showing images. R2 sets
    // no CORP header, so this matches production; the signed query string is the access control.
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.status(200).end(bytes);
  }
}

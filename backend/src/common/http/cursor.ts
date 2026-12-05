import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { env } from '../../config/env';
import { AppError } from '../errors/app-error';

/** Signed opaque cursors (PRD §6.6). Payload is any small JSON value, e.g. { t, id }. */
export function encodeCursor(payload: unknown): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function decodeCursor<T>(cursor: string | undefined): T | undefined {
  if (!cursor) return undefined;
  const [body, sig] = cursor.split('.');
  if (!body || !sig) throw new AppError('INVALID_CURSOR');
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) throw new AppError('INVALID_CURSOR');
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
  } catch {
    throw new AppError('INVALID_CURSOR');
  }
}

function sign(body: string): string {
  return createHmac('sha256', env().CURSOR_SECRET).update(body).digest('base64url').slice(0, 32);
}

/** Spread into a query schema: `z.strictObject({ ...zPageQuery, status: ... })`. */
export const zPageQuery = {
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().max(2048).optional(),
};

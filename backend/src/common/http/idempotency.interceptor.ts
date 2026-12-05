import { applyDecorators, CallHandler, ExecutionContext, Injectable, NestInterceptor, UseInterceptors } from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';
import { and, eq, sql } from 'drizzle-orm';
import type { Response } from 'express';
import { catchError, from, mergeMap, Observable, of, throwError } from 'rxjs';
import { DbService } from '../../db/db.service';
import { idempotencyKeys } from '../../db/schema';
import { AppError } from '../errors/app-error';
import type { AuthedRequest } from '../security/decorators';
import { sha256 } from '../security/tokens';

const KEY_RE = /^[A-Za-z0-9_\-:.]{8,128}$/;
const TTL_HOURS = 24;
/** An IN_PROGRESS row older than this is assumed abandoned (crashed process) and taken over. */
const STALE_IN_PROGRESS_SECONDS = 60;

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const entries = Object.keys(value as Record<string, unknown>)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify((value as Record<string, unknown>)[k])}`);
  return `{${entries.join(',')}}`;
}

/**
 * Idempotency-Key handling for resource-creating POSTs (PRD §6.4).
 * First response is stored for 24 h per (user, key) and replayed with `Idempotent-Replayed: true`.
 * Failed requests are not stored, so the client may retry with the same key.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly dbs: DbService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const res = context.switchToHttp().getResponse<Response>();

    const key = req.header('idempotency-key');
    if (!key) throw new AppError('IDEMPOTENCY_KEY_REQUIRED');
    if (!KEY_RE.test(key)) {
      throw AppError.validation([
        { field: 'Idempotency-Key', code: 'INVALID_FORMAT', message: 'Must be 8–128 characters of [A-Za-z0-9_-:.]' },
      ]);
    }

    const scope = req.actor ? `u:${req.actor.userId}` : 'public';
    const requestHash = sha256(`${req.method} ${req.baseUrl}${req.path}\n${stableStringify(req.body ?? null)}`);

    return from(this.claim(scope, key, requestHash)).pipe(
      mergeMap((replay) => {
        if (replay) {
          res.status(replay.status);
          res.setHeader('Idempotent-Replayed', 'true');
          return of(replay.body);
        }
        return next.handle().pipe(
          mergeMap((body) => from(this.complete(scope, key, res.statusCode, body)).pipe(mergeMap(() => of(body)))),
          catchError((err) => from(this.release(scope, key)).pipe(mergeMap(() => throwError(() => err)))),
        );
      }),
    );
  }

  /** Returns a stored response to replay, or null when this request now owns the key. */
  private async claim(scope: string, key: string, requestHash: string): Promise<{ status: number; body: unknown } | null> {
    const db = this.dbs.db;
    const inserted = await db
      .insert(idempotencyKeys)
      .values({ scope, key, requestHash, expiresAt: sql`now() + make_interval(hours => ${TTL_HOURS})` })
      .onConflictDoNothing()
      .returning({ key: idempotencyKeys.key });
    if (inserted.length) return null;

    const [existing] = await db
      .select()
      .from(idempotencyKeys)
      .where(and(eq(idempotencyKeys.scope, scope), eq(idempotencyKeys.key, key)));
    if (!existing) return this.claim(scope, key, requestHash);

    const expired = existing.expiresAt.getTime() <= Date.now();
    const stale =
      existing.state === 'IN_PROGRESS' && Date.now() - existing.createdAt.getTime() > STALE_IN_PROGRESS_SECONDS * 1000;
    if (expired || stale) {
      await this.release(scope, key);
      return this.claim(scope, key, requestHash);
    }
    if (existing.requestHash !== requestHash) throw new AppError('IDEMPOTENCY_KEY_REUSED');
    if (existing.state === 'IN_PROGRESS') throw new AppError('IDEMPOTENCY_IN_PROGRESS');
    return { status: existing.responseStatus ?? 200, body: existing.responseBody };
  }

  private async complete(scope: string, key: string, status: number, body: unknown): Promise<void> {
    await this.dbs.db
      .update(idempotencyKeys)
      .set({ state: 'COMPLETED', responseStatus: status, responseBody: body ?? null })
      .where(and(eq(idempotencyKeys.scope, scope), eq(idempotencyKeys.key, key)));
  }

  private async release(scope: string, key: string): Promise<void> {
    await this.dbs.db
      .delete(idempotencyKeys)
      .where(and(eq(idempotencyKeys.scope, scope), eq(idempotencyKeys.key, key)));
  }
}

/** Marks a resource-creating POST as requiring Idempotency-Key. */
export const Idempotent = () =>
  applyDecorators(
    UseInterceptors(IdempotencyInterceptor),
    ApiHeader({ name: 'Idempotency-Key', required: true, description: '8–128 characters; replays return the first response' }),
  );

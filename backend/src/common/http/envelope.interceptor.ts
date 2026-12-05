import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Response } from 'express';
import { map, Observable } from 'rxjs';
import { requestContext } from '../context/request-context';

/** Returned by list handlers; rendered as `data: items, meta.nextCursor`. */
export class Page<T> {
  constructor(
    readonly items: T[],
    readonly nextCursor: string | null,
  ) {}

  map<U>(fn: (item: T) => U): Page<U> {
    return new Page(this.items.map(fn), this.nextCursor);
  }
}

/** Wraps successful responses as `{ data, meta: { requestId, timestamp } }` (PRD §6.2). */
@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const res = context.switchToHttp().getResponse<Response>();
    return next.handle().pipe(
      map((value) => {
        if (res.statusCode === 204) return undefined;
        const meta: Record<string, unknown> = {
          requestId: requestContext.get()?.requestId,
          timestamp: new Date().toISOString(),
        };
        if (value instanceof Page) {
          meta.nextCursor = value.nextCursor;
          return { data: value.items, meta };
        }
        return { data: value ?? null, meta };
      }),
    );
  }
}

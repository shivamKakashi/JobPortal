import { and, asc, desc, eq, gt, lt, or, SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { decodeCursor, encodeCursor } from './cursor';
import { Page } from './envelope.interceptor';

type CursorValue = string | number;
interface Cursor {
  v: CursorValue;
  id: string;
}

/**
 * Keyset pagination over (sortColumn, id) with signed cursors (PRD §6.6).
 * Fetch `limit + 1` rows ordered by `orderBy(...)`, then pass them to `page(...)`.
 */
export class Keyset {
  private readonly after?: Cursor;

  constructor(
    private readonly sortCol: AnyPgColumn,
    private readonly idCol: AnyPgColumn,
    cursor: string | undefined,
    private readonly direction: 'asc' | 'desc' = 'desc',
    private readonly kind: 'date' | 'number' | 'string' = 'date',
  ) {
    this.after = decodeCursor<Cursor>(cursor);
  }

  where(): SQL | undefined {
    if (!this.after) return undefined;
    const v = this.kind === 'date' ? new Date(this.after.v as string) : this.after.v;
    const cmp = this.direction === 'desc' ? lt : gt;
    return or(cmp(this.sortCol, v), and(eq(this.sortCol, v), cmp(this.idCol, this.after.id)));
  }

  orderBy(): SQL[] {
    const dir = this.direction === 'desc' ? desc : asc;
    return [dir(this.sortCol), dir(this.idCol)];
  }

  page<T>(rows: T[], limit: number, key: (row: T) => { v: Date | CursorValue | null; id: string }): Page<T> {
    const items = rows.slice(0, limit);
    if (rows.length <= limit || items.length === 0) return new Page(items, null);
    const last = key(items[items.length - 1]);
    const v = last.v instanceof Date ? last.v.toISOString() : (last.v ?? '');
    return new Page(items, encodeCursor({ v, id: last.id }));
  }
}

/** Offset cursors for result sets ranked by a computed score (talent search, match score). */
export function offsetFromCursor(cursor: string | undefined): number {
  const c = decodeCursor<{ o: number }>(cursor);
  return c && Number.isInteger(c.o) && c.o >= 0 ? c.o : 0;
}

export function offsetPage<T>(rows: T[], limit: number, offset: number): Page<T> {
  const items = rows.slice(0, limit);
  return new Page(items, rows.length > limit ? encodeCursor({ o: offset + limit }) : null);
}

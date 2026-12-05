import { auditLogs } from '../../db/schema';
import type { Queryable } from '../../db/db.service';
import type { Actor } from '../context/request-context';
import { requestContext } from '../context/request-context';

export interface AuditEntry {
  action: string;
  targetType: string;
  targetId?: string | null;
  companyId?: string | null;
  reason?: string | null;
  before?: unknown;
  after?: unknown;
}

/**
 * Explicit audit rows for events that are not a plain row change (decisions with reasons,
 * overrides, setting changes). Row-level changes are already audited by DB triggers.
 */
export async function audit(q: Queryable, actor: Actor | null, entry: AuditEntry): Promise<void> {
  const ctx = requestContext.get();
  await q.insert(auditLogs).values({
    actorUserId: actor?.userId ?? null,
    actorRole: actor?.role ?? 'SYSTEM',
    action: entry.action,
    targetType: entry.targetType,
    targetId: entry.targetId ?? null,
    companyId: entry.companyId ?? null,
    reason: entry.reason ?? null,
    before: entry.before ?? null,
    after: entry.after ?? null,
    requestId: ctx?.requestId ?? null,
    ip: ctx?.ip ?? null,
  });
}

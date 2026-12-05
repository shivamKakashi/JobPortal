import { Injectable } from '@nestjs/common';
import { and, count, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Actor } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { Keyset } from '../../common/http/paging';
import { DbService, Queryable } from '../../db/db.service';
import { notificationPreferences, notifications, users } from '../../db/schema';
import { EmailService } from '../email/email.service';

export interface NotifyInput {
  userIds: string[];
  type: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  /** Frontend path the email button opens. */
  link?: string;
  /** Mirror to email (PRD D15); users can opt out per type (P1). */
  email?: boolean;
}

/** Event types a user can switch email off for (PRD §5.4). Security email is never listed here. */
export const NOTIFICATION_TYPES: Record<string, string> = {
  APPLICATION_SUBMITTED: 'Receipt when you apply',
  APPLICATION_RECEIVED: 'A new applicant for your company',
  APPLICATION_STAGE_CHANGED: 'Your application moved stage',
  APPLICATION_WITHDRAWN: 'An applicant withdrew',
  JOB_CLOSING_SOON: 'A saved job closes in 48 hours',
  JOB_INVITATION: 'A company invited you to apply',
  REAPPLY_GRANTED: 'HiLabs allowed you to apply again',
  HR_AWAITING_APPROVAL: 'A new HR is waiting for approval',
  HR_MEMBERSHIP_ACTIVE: 'Your company access was approved',
  HR_MEMBERSHIP_REJECTED: 'Your company access was declined',
  COMPANY_ACTIVE: 'Company approved or reactivated',
  COMPANY_REJECTED: 'Company rejected',
  COMPANY_SUSPENDED: 'Company suspended',
  COMPANY_AWAITING_REVIEW: 'A company is waiting for review',
  COMPANY_PERMISSIONS_CHANGED: 'HiLabs changed company settings',
  FILE_REJECTED: 'An upload was rejected',
  OVERRIDE_APPLIED: 'HiLabs applied an override',
  SUPPORT_MESSAGE: 'New support message',
};

/** In-app notice plus email for every event in PRD §5.4, written inside the caller's transaction. */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly email: EmailService,
    private readonly dbs: DbService,
  ) {}

  async notify(q: Queryable, input: NotifyInput): Promise<void> {
    const userIds = [...new Set(input.userIds)];
    if (userIds.length === 0) return;
    await q.insert(notifications).values(
      userIds.map((userId) => ({
        userId,
        type: input.type,
        title: input.title,
        body: input.body,
        data: { ...(input.data ?? {}), ...(input.link ? { link: input.link } : {}) },
      })),
    );
    if (input.email === false) return;
    const optedOut = await q
      .select({ userId: notificationPreferences.userId })
      .from(notificationPreferences)
      .where(
        and(
          inArray(notificationPreferences.userId, userIds),
          eq(notificationPreferences.type, input.type),
          eq(notificationPreferences.emailEnabled, false),
        ),
      );
    const skip = new Set(optedOut.map((o) => o.userId));
    const recipients = await q
      .select({ id: users.id, email: users.email, status: users.status })
      .from(users)
      .where(inArray(users.id, userIds));
    for (const r of recipients) {
      if (r.status !== 'ACTIVE' || skip.has(r.id)) continue;
      await this.email.enqueue(q, {
        to: r.email,
        userId: r.id,
        category: 'NOTIFICATION',
        template: 'notification',
        payload: { title: input.title, body: input.body, link: input.link },
      });
    }
  }

  // ───────────── endpoints (PRD §7.9) ─────────────

  private view(n: typeof notifications.$inferSelect) {
    return { id: n.id, type: n.type, title: n.title, body: n.body, data: n.data, read: !!n.readAt, readAt: n.readAt, createdAt: n.createdAt };
  }

  async list(actor: Actor, q: { unreadOnly?: boolean; limit: number; cursor?: string }) {
    const ks = new Keyset(notifications.createdAt, notifications.id, q.cursor);
    const rows = await this.dbs.read((db) =>
      db
        .select()
        .from(notifications)
        .where(and(eq(notifications.userId, actor.userId), q.unreadOnly ? isNull(notifications.readAt) : undefined, ks.where()))
        .orderBy(...ks.orderBy())
        .limit(q.limit + 1),
    );
    return ks.page(rows, q.limit, (r) => ({ v: r.createdAt, id: r.id })).map((n) => this.view(n));
  }

  async unreadCount(actor: Actor) {
    const [row] = await this.dbs.read((db) =>
      db.select({ n: count() }).from(notifications).where(and(eq(notifications.userId, actor.userId), isNull(notifications.readAt))),
    );
    return { count: row?.n ?? 0 };
  }

  async markRead(actor: Actor, id: string) {
    const [row] = await this.dbs.tx((tx) =>
      tx
        .update(notifications)
        .set({ readAt: sql`coalesce(${notifications.readAt}, now())` })
        .where(and(eq(notifications.id, id), eq(notifications.userId, actor.userId)))
        .returning(),
    );
    if (!row) throw new AppError('NOT_FOUND', 'Notification not found');
    return this.view(row);
  }

  async markAllRead(actor: Actor) {
    const rows = await this.dbs.tx((tx) =>
      tx
        .update(notifications)
        .set({ readAt: new Date() })
        .where(and(eq(notifications.userId, actor.userId), isNull(notifications.readAt)))
        .returning({ id: notifications.id }),
    );
    return { updated: rows.length };
  }

  async getPreferences(actor: Actor) {
    const rows = await this.dbs.read((db) => db.select().from(notificationPreferences).where(eq(notificationPreferences.userId, actor.userId)));
    const off = new Map(rows.map((r) => [r.type, r.emailEnabled]));
    return {
      inAppAlwaysOn: true,
      securityEmailAlwaysOn: true,
      preferences: Object.entries(NOTIFICATION_TYPES).map(([type, description]) => ({ type, description, emailEnabled: off.get(type) ?? true })),
    };
  }

  async putPreferences(actor: Actor, prefs: Array<{ type: string; emailEnabled: boolean }>) {
    const unknown = prefs.filter((p) => !NOTIFICATION_TYPES[p.type]);
    if (unknown.length) {
      throw AppError.validation(unknown.map((u) => ({ field: 'preferences', code: 'UNKNOWN_TYPE', message: `Unknown notification type ${u.type}` })));
    }
    await this.dbs.tx(async (tx) => {
      for (const p of prefs) {
        await tx
          .insert(notificationPreferences)
          .values({ userId: actor.userId, type: p.type, emailEnabled: p.emailEnabled })
          .onConflictDoUpdate({ target: [notificationPreferences.userId, notificationPreferences.type], set: { emailEnabled: p.emailEnabled } });
      }
    });
    return this.getPreferences(actor);
  }
}

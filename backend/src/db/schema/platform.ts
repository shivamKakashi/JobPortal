import { sql } from 'drizzle-orm';
import {
  bigserial,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { emailCategory, idempotencyState, outboxStatus } from './enums';
import { users } from './identity';

export const notifications = pgTable(
  'notifications',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text().notNull(),
    title: text().notNull(),
    body: text().notNull(),
    data: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    readAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('notifications_user_created_idx').on(t.userId, t.createdAt.desc()),
    index('notifications_unread_idx')
      .on(t.userId)
      .where(sql`${t.readAt} is null`),
  ],
);

/**
 * Transactional outbox for email (PRD §5.4). Rows are written in the same transaction
 * as the business change; a worker sends them, security mail first, under a daily cap.
 */
export const emailOutbox = pgTable(
  'email_outbox',
  {
    id: uuid().primaryKey().defaultRandom(),
    toEmail: text().notNull(),
    userId: uuid().references(() => users.id, { onDelete: 'set null' }),
    category: emailCategory().notNull(),
    template: text().notNull(),
    payload: jsonb().$type<Record<string, unknown>>().notNull(),
    status: outboxStatus().notNull().default('PENDING'),
    attempts: integer().notNull().default(0),
    nextAttemptAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastError: text(),
    providerMessageId: text(),
    sentOn: date({ mode: 'string' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index('email_outbox_due_idx')
      .on(t.category, t.nextAttemptAt)
      .where(sql`${t.status} = 'PENDING'`),
    index('email_outbox_sent_on_idx').on(t.sentOn),
  ],
);

/** Stored first responses for Idempotency-Key replays, 24 h per user + key (PRD §6.4). */
export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    scope: text().notNull(),
    key: text().notNull(),
    requestHash: text().notNull(),
    state: idempotencyState().notNull().default('IN_PROGRESS'),
    responseStatus: integer(),
    responseBody: jsonb(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.scope, t.key] }), index('idempotency_keys_expires_idx').on(t.expiresAt)],
);

/** Written by DB triggers (before/after) and by services for non-row events (PRD §6.7). */
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    actorUserId: uuid(),
    actorRole: text(),
    action: text().notNull(),
    targetType: text().notNull(),
    targetId: text(),
    companyId: uuid(),
    before: jsonb(),
    after: jsonb(),
    reason: text(),
    requestId: text(),
    ip: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('audit_logs_target_idx').on(t.targetType, t.targetId, t.createdAt.desc()),
    index('audit_logs_actor_idx').on(t.actorUserId, t.createdAt.desc()),
    index('audit_logs_company_idx').on(t.companyId, t.createdAt.desc()),
  ],
);

/** Single-row settings table (PRD §10.1). Ranges are enforced here and in the API. */
export const platformSettings = pgTable(
  'platform_settings',
  {
    id: integer().primaryKey().default(1),
    hrInvitationTtlDays: integer().notNull().default(7),
    companyInvitationTtlDays: integer().notNull().default(14),
    applyCompletionThreshold: integer().notNull().default(50),
    talentSearchCompletionThreshold: integer().notNull().default(80),
    maxApplicationsPerStudentPerDay: integer().notNull().default(30),
    talentProfileViewsPerCompanyPerDay: integer().notNull().default(200),
    idleSessionTimeoutMinutes: integer().notNull().default(30),
    reapplyCooldownDays: integer().notNull().default(90),
    version: integer().notNull().default(1),
    updatedBy: uuid().references(() => users.id),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('platform_settings_singleton', sql`${t.id} = 1`),
    check('hr_invitation_ttl_range', sql`${t.hrInvitationTtlDays} between 1 and 30`),
    check('company_invitation_ttl_range', sql`${t.companyInvitationTtlDays} between 1 and 60`),
    check('apply_threshold_range', sql`${t.applyCompletionThreshold} between 0 and 100`),
    check(
      'talent_threshold_range',
      sql`${t.talentSearchCompletionThreshold} between 0 and 100 and ${t.talentSearchCompletionThreshold} >= ${t.applyCompletionThreshold}`,
    ),
    check('max_applications_range', sql`${t.maxApplicationsPerStudentPerDay} between 1 and 200`),
    check('profile_views_range', sql`${t.talentProfileViewsPerCompanyPerDay} between 10 and 5000`),
    check('idle_timeout_range', sql`${t.idleSessionTimeoutMinutes} between 15 and 120`),
    check('reapply_cooldown_range', sql`${t.reapplyCooldownDays} between 0 and 365`),
  ],
);

export const featureFlags = pgTable('feature_flags', {
  key: text().primaryKey(),
  enabled: boolean().notNull().default(false),
  description: text(),
  updatedBy: uuid().references(() => users.id),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

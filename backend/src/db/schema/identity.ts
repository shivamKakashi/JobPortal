import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { oneTimeTokenPurpose, userRole, userStatus } from './enums';

const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
};

/**
 * Every account. No row exists until its email is proven (PRD §3, D10/D11),
 * except staff and Route-B admins, which wait in PENDING_ACTIVATION with no password.
 */
export const users = pgTable(
  'users',
  {
    id: uuid().primaryKey().defaultRandom(),
    email: text().notNull().unique(),
    passwordHash: text(),
    role: userRole().notNull(),
    status: userStatus().notNull().default('PENDING_ACTIVATION'),
    name: text().notNull(),
    emailVerifiedAt: timestamp({ withTimezone: true }),
    failedLoginCount: integer().notNull().default(0),
    lockedUntil: timestamp({ withTimezone: true }),
    lastLoginAt: timestamp({ withTimezone: true }),
    passwordChangedAt: timestamp({ withTimezone: true }),
    deactivatedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check('users_email_lowercase', sql`${t.email} = lower(${t.email})`),
    check('users_active_has_password', sql`${t.status} <> 'ACTIVE' or ${t.passwordHash} is not null`),
    index('users_role_idx').on(t.role),
  ],
);

/** One row per signed-in device. `id` is the `sid` JWT claim and is stable across refresh rotations. */
export const refreshSessions = pgTable(
  'refresh_sessions',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    userAgent: text().notNull().default(''),
    ip: text().notNull().default(''),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    absoluteExpiresAt: timestamp({ withTimezone: true }).notNull(),
    revokedAt: timestamp({ withTimezone: true }),
    revokedReason: text(),
  },
  (t) => [index('refresh_sessions_user_idx').on(t.userId)],
);

/**
 * Every refresh token ever issued for a session, SHA-256 hashed. A token whose
 * `rotatedAt` is set and is presented again means theft → revoke the session (PRD §6.1).
 */
export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid().primaryKey().defaultRandom(),
    sessionId: uuid()
      .notNull()
      .references(() => refreshSessions.id, { onDelete: 'cascade' }),
    tokenHash: text().notNull().unique(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    rotatedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index('refresh_tokens_session_idx').on(t.sessionId)],
);

/**
 * Single-use emailed links: student registration, email verification, activation, password reset.
 * Only the SHA-256 hash is stored; the raw token only ever lives in the email.
 */
export const oneTimeTokens = pgTable(
  'one_time_tokens',
  {
    id: uuid().primaryKey().defaultRandom(),
    purpose: oneTimeTokenPurpose().notNull(),
    tokenHash: text().notNull().unique(),
    email: text().notNull(),
    userId: uuid().references(() => users.id, { onDelete: 'cascade' }),
    payload: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    usedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('one_time_tokens_email_purpose_idx').on(t.email, t.purpose),
    index('one_time_tokens_user_purpose_idx').on(t.userId, t.purpose),
  ],
);

/**
 * Personal access tokens for AI tools that connect over MCP (Claude Code, Codex, Antigravity…).
 * A token acts as its owner, only on the MCP endpoint. Only the SHA-256 hash is stored; the raw
 * token is shown once when it is created.
 */
export const apiTokens = pgTable(
  'api_tokens',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    tokenHash: text().notNull().unique(),
    /** First characters of the raw token, shown in lists so the owner can tell tokens apart. */
    tokenPrefix: text().notNull(),
    /** false = the token can only call read tools. */
    allowWrites: boolean().notNull().default(false),
    lastUsedAt: timestamp({ withTimezone: true }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    revokedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('api_tokens_user_idx').on(t.userId)],
);

import { type AnyPgColumn, boolean, index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './identity';

/**
 * OAuth clients that may ask users for MCP access: Claude, ChatGPT and other AI apps.
 * `dcr` rows come from dynamic client registration; `cimd` rows cache a Client ID Metadata
 * Document, whose URL is the client id.
 */
export const oauthClients = pgTable('oauth_clients', {
  id: text().primaryKey(),
  kind: text().$type<'dcr' | 'cimd'>().notNull(),
  name: text().notNull(),
  clientUri: text(),
  redirectUris: jsonb().$type<string[]>().notNull(),
  metadataFetchedAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/**
 * One sign-in attempt from an AI app: created when the browser reaches /oauth/authorize, decided
 * on the consent page, then exchanged once for tokens. Only the code's SHA-256 hash is stored.
 */
export const oauthAuthorizationRequests = pgTable('oauth_authorization_requests', {
  id: uuid().primaryKey().defaultRandom(),
  clientId: text()
    .notNull()
    .references(() => oauthClients.id, { onDelete: 'cascade' }),
  redirectUri: text().notNull(),
  state: text(),
  codeChallenge: text().notNull(),
  scope: text().notNull(),
  resource: text().notNull(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  userId: uuid().references(() => users.id, { onDelete: 'cascade' }),
  allowWrites: boolean(),
  codeHash: text().unique(),
  codeExpiresAt: timestamp({ withTimezone: true }),
  decidedAt: timestamp({ withTimezone: true }),
  usedAt: timestamp({ withTimezone: true }),
  /** Grant the code was exchanged for, so a replayed code can revoke it (OAuth 2.1 §4.1.3). */
  grantId: uuid().references((): AnyPgColumn => oauthGrants.id, { onDelete: 'set null' }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/**
 * A user's approval of one AI app. Shown under Settings → AI assistants as a connected app;
 * revoking it ends every token issued under it.
 */
export const oauthGrants = pgTable(
  'oauth_grants',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    clientId: text()
      .notNull()
      .references(() => oauthClients.id, { onDelete: 'cascade' }),
    clientName: text().notNull(),
    allowWrites: boolean().notNull(),
    scope: text().notNull(),
    resource: text().notNull(),
    lastUsedAt: timestamp({ withTimezone: true }),
    revokedAt: timestamp({ withTimezone: true }),
    revokedReason: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('oauth_grants_user_idx').on(t.userId)],
);

/** Access and refresh tokens under a grant, stored as SHA-256 hashes. Refresh tokens rotate on use. */
export const oauthTokens = pgTable(
  'oauth_tokens',
  {
    id: uuid().primaryKey().defaultRandom(),
    grantId: uuid()
      .notNull()
      .references(() => oauthGrants.id, { onDelete: 'cascade' }),
    kind: text().$type<'access' | 'refresh'>().notNull(),
    tokenHash: text().notNull().unique(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    rotatedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('oauth_tokens_grant_idx').on(t.grantId)],
);

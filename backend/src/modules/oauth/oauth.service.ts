import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { and, desc, eq, isNull, lt } from 'drizzle-orm';
import type { Actor } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import {
  OAUTH_ACCESS_PREFIX,
  OAUTH_REFRESH_PREFIX,
  oauthUrls,
  sameResource,
  SCOPE_READ,
  SCOPE_WRITE,
  SCOPES_SUPPORTED,
} from '../../common/security/oauth-config';
import { addDays, addMinutes, generateToken, sha256 } from '../../common/security/tokens';
import { DbService, type Tx } from '../../db/db.service';
import { oauthAuthorizationRequests, oauthClients, oauthGrants, oauthTokens } from '../../db/schema';
import { FeatureFlagsService } from '../settings/feature-flags.service';
import {
  ClientMetadataError,
  fetchClientMetadata,
  isAllowedRedirectUri,
  isMetadataDocumentUrl,
  redirectUriMatches,
} from './client-metadata';

const REQUEST_TTL_MINUTES = 10;
const CODE_TTL_MINUTES = 2;
const ACCESS_TTL_SECONDS = 3600;
const REFRESH_TTL_DAYS = 90;
/** Client ID Metadata Documents are fetched again after this long. */
const METADATA_TTL_MS = 60 * 60_000;

/** An OAuth protocol error, rendered as `{ error, error_description }` (RFC 6749 §5.2). */
export class OAuthError extends Error {
  constructor(
    readonly error: string,
    readonly description: string,
    readonly status = 400,
  ) {
    super(description);
  }
}

type Client = typeof oauthClients.$inferSelect;
type AuthorizeQuery = Record<string, string | undefined>;

@Injectable()
export class OAuthService {
  private readonly logger = new Logger('OAuth');

  constructor(
    private readonly dbs: DbService,
    private readonly flags: FeatureFlagsService,
  ) {}

  enabled(): Promise<boolean> {
    return this.flags.isEnabled('mcp_access');
  }

  /* ───────────── Discovery ───────────── */

  /** OAuth 2.0 Protected Resource Metadata for the MCP endpoint (RFC 9728). */
  protectedResourceMetadata() {
    const u = oauthUrls();
    return {
      resource: u.resource,
      authorization_servers: [u.issuer],
      scopes_supported: SCOPES_SUPPORTED,
      bearer_methods_supported: ['header'],
      resource_name: 'HiLabs Careers',
    };
  }

  /** OAuth 2.0 Authorization Server Metadata (RFC 8414). */
  authorizationServerMetadata() {
    const u = oauthUrls();
    return {
      issuer: u.issuer,
      authorization_endpoint: u.authorizationEndpoint,
      token_endpoint: u.tokenEndpoint,
      registration_endpoint: u.registrationEndpoint,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      scopes_supported: SCOPES_SUPPORTED,
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    };
  }

  /* ───────────── Clients ───────────── */

  /** Dynamic Client Registration (RFC 7591). Every client is public and must use PKCE. */
  async register(body: unknown) {
    const b = (body ?? {}) as Record<string, unknown>;
    const uris = b.redirect_uris;
    if (!Array.isArray(uris) || !uris.length || uris.length > 10 || !uris.every((u) => typeof u === 'string' && isAllowedRedirectUri(u))) {
      throw new OAuthError('invalid_redirect_uri', 'redirect_uris must list 1-10 HTTPS URLs, or HTTP loopback URLs, without fragments');
    }
    const name = typeof b.client_name === 'string' && b.client_name.trim() ? b.client_name.trim().slice(0, 100) : 'MCP client';
    const clientUri = typeof b.client_uri === 'string' && /^https:\/\//.test(b.client_uri) ? b.client_uri.slice(0, 500) : null;
    const id = `hlc_client_${randomBytes(18).toString('base64url')}`;
    const [row] = await this.dbs.tx((tx) =>
      tx.insert(oauthClients).values({ id, kind: 'dcr', name, clientUri, redirectUris: uris as string[] }).returning(),
    );
    return {
      client_id: row.id,
      client_id_issued_at: Math.floor(row.createdAt.getTime() / 1000),
      client_name: row.name,
      ...(row.clientUri ? { client_uri: row.clientUri } : {}),
      redirect_uris: row.redirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    };
  }

  /** A registered client, or one identified by a Client ID Metadata Document URL (fetched and cached). */
  private async resolveClient(clientId: string): Promise<Client> {
    const [existing] = await this.dbs.read((db) => db.select().from(oauthClients).where(eq(oauthClients.id, clientId)).limit(1));
    if (!isMetadataDocumentUrl(clientId)) {
      if (!existing || existing.kind !== 'dcr') throw new OAuthError('invalid_client', 'Unknown client_id');
      return existing;
    }
    if (existing?.metadataFetchedAt && Date.now() - existing.metadataFetchedAt.getTime() < METADATA_TTL_MS) return existing;

    let meta;
    try {
      meta = await fetchClientMetadata(clientId);
    } catch (err) {
      if (err instanceof ClientMetadataError) throw new OAuthError('invalid_client', err.message);
      throw err;
    }
    const values = { name: meta.name, clientUri: meta.clientUri, redirectUris: meta.redirectUris, metadataFetchedAt: new Date() };
    const [row] = await this.dbs.tx((tx) =>
      tx
        .insert(oauthClients)
        .values({ id: clientId, kind: 'cimd', ...values })
        .onConflictDoUpdate({ target: oauthClients.id, set: values })
        .returning(),
    );
    return row;
  }

  /* ───────────── Authorization ───────────── */

  /**
   * GET /oauth/authorize. Validates the request and returns where to send the browser: our consent
   * page, or back to the client with an error once its redirect URI is known to be genuine.
   */
  async authorize(q: AuthorizeQuery): Promise<string> {
    const { consentPage, issuer, resource } = oauthUrls();
    const page = (error: string, description: string) =>
      `${consentPage}?${new URLSearchParams({ error, error_description: description }).toString()}`;

    if (!(await this.enabled())) return page('temporarily_unavailable', 'Connecting AI apps is switched off');
    if (!q.client_id) return page('invalid_request', 'client_id is missing');

    let client: Client;
    try {
      client = await this.resolveClient(q.client_id);
    } catch (err) {
      if (err instanceof OAuthError) return page(err.error, err.description);
      throw err;
    }

    const redirectUri = q.redirect_uri ?? (client.redirectUris.length === 1 ? client.redirectUris[0] : undefined);
    if (!redirectUri || !client.redirectUris.some((r) => redirectUriMatches(r, redirectUri))) {
      return page('invalid_request', 'redirect_uri is missing or not registered for this client');
    }

    // From here the redirect URI is trusted, so errors go back to the client (RFC 6749 §4.1.2.1).
    const back = (params: Record<string, string>) => withParams(redirectUri, { ...params, ...(q.state ? { state: q.state } : {}), iss: issuer });
    if (q.response_type !== 'code') return back({ error: 'unsupported_response_type', error_description: 'Only response_type=code is supported' });
    if (!q.code_challenge || q.code_challenge_method !== 'S256') {
      return back({ error: 'invalid_request', error_description: 'PKCE with code_challenge_method=S256 is required' });
    }
    if (q.resource && !sameResource(q.resource, resource)) {
      return back({ error: 'invalid_target', error_description: 'This server only issues tokens for its MCP endpoint' });
    }

    // Unknown scopes (such as offline_access) are ignored. With none of ours, the app gets to ask for both.
    const asked = (q.scope ?? '').split(' ').filter((s) => SCOPES_SUPPORTED.includes(s));
    const scope = (asked.length ? [...new Set([SCOPE_READ, ...asked])] : SCOPES_SUPPORTED).join(' ');

    const [row] = await this.dbs.tx((tx) =>
      tx
        .insert(oauthAuthorizationRequests)
        .values({
          clientId: client.id,
          redirectUri,
          state: q.state ?? null,
          codeChallenge: q.code_challenge!,
          scope,
          resource,
          expiresAt: addMinutes(new Date(), REQUEST_TTL_MINUTES),
        })
        .returning({ id: oauthAuthorizationRequests.id }),
    );
    return `${consentPage}?request=${row.id}`;
  }

  private async openRequest(id: string) {
    const [row] = await this.dbs.read((db) =>
      db
        .select({ r: oauthAuthorizationRequests, c: oauthClients })
        .from(oauthAuthorizationRequests)
        .innerJoin(oauthClients, eq(oauthClients.id, oauthAuthorizationRequests.clientId))
        .where(eq(oauthAuthorizationRequests.id, id))
        .limit(1),
    );
    if (!row) throw new AppError('NOT_FOUND', 'This connection request was not found');
    if (row.r.decidedAt || row.r.expiresAt < new Date()) {
      throw new AppError('LINK_EXPIRED', 'This connection request has expired. Start connecting again from the AI app.');
    }
    return row;
  }

  /** What the consent page shows. */
  async describeRequest(id: string) {
    await this.flags.require('mcp_access');
    const { r, c } = await this.openRequest(id);
    const redirect = new URL(r.redirectUri);
    const loopback = (u: string) => /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/)/.test(u);
    return {
      requestId: r.id,
      client: {
        name: c.name,
        clientUri: c.clientUri,
        verified: c.kind === 'cimd',
        identifier: c.kind === 'cimd' ? new URL(c.id).host : null,
      },
      redirectHost: redirect.host,
      loopbackOnly: c.redirectUris.every(loopback),
      canRequestWrites: r.scope.split(' ').includes(SCOPE_WRITE),
      expiresAt: r.expiresAt,
    };
  }

  /** The signed-in user approves or denies. Returns where the browser goes next. */
  async decide(actor: Actor, id: string, input: { approve: boolean; allowWrites: boolean }) {
    await this.flags.require('mcp_access');
    const { r } = await this.openRequest(id);
    const { issuer } = oauthUrls();
    const extra = { ...(r.state ? { state: r.state } : {}), iss: issuer };

    if (!input.approve) {
      await this.dbs.tx((tx) => tx.update(oauthAuthorizationRequests).set({ decidedAt: new Date() }).where(eq(oauthAuthorizationRequests.id, id)));
      return { redirectUrl: withParams(r.redirectUri, { error: 'access_denied', error_description: 'The user declined', ...extra }) };
    }

    const code = generateToken();
    const allowWrites = input.allowWrites && r.scope.split(' ').includes(SCOPE_WRITE);
    const decided = await this.dbs.tx((tx) =>
      tx
        .update(oauthAuthorizationRequests)
        .set({ userId: actor.userId, allowWrites, codeHash: sha256(code), codeExpiresAt: addMinutes(new Date(), CODE_TTL_MINUTES), decidedAt: new Date() })
        .where(and(eq(oauthAuthorizationRequests.id, id), isNull(oauthAuthorizationRequests.decidedAt)))
        .returning({ id: oauthAuthorizationRequests.id }),
    );
    if (!decided.length) throw new AppError('LINK_EXPIRED', 'This connection request was already answered');
    return { redirectUrl: withParams(r.redirectUri, { code, ...extra }) };
  }

  /* ───────────── Tokens ───────────── */

  /** POST /oauth/token for the authorization_code and refresh_token grants. Public clients only. */
  async token(body: Record<string, unknown>) {
    if (!(await this.enabled())) throw new OAuthError('temporarily_unavailable', 'Connecting AI apps is switched off', 503);
    const str = (k: string) => (typeof body[k] === 'string' ? (body[k] as string) : undefined);
    const grantType = str('grant_type');
    if (grantType === 'authorization_code') return this.exchangeCode(str);
    if (grantType === 'refresh_token') return this.refresh(str);
    throw new OAuthError('unsupported_grant_type', 'Use authorization_code or refresh_token');
  }

  private async exchangeCode(str: (k: string) => string | undefined) {
    const code = str('code');
    const verifier = str('code_verifier');
    const clientId = str('client_id');
    if (!code || !verifier || !clientId) throw new OAuthError('invalid_request', 'code, code_verifier and client_id are required');
    if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) throw new OAuthError('invalid_grant', 'code_verifier is malformed');

    const result = await this.dbs.tx(async (tx) => {
      const [r] = await tx.select().from(oauthAuthorizationRequests).where(eq(oauthAuthorizationRequests.codeHash, sha256(code))).for('update').limit(1);
      if (!r || !r.userId || !r.codeExpiresAt) throw new OAuthError('invalid_grant', 'Authorization code is invalid');
      // Handled after this transaction: throwing here would roll the revocation back.
      if (r.usedAt) return { reusedGrantId: r.grantId, requestId: r.id };
      if (r.codeExpiresAt < new Date()) throw new OAuthError('invalid_grant', 'Authorization code has expired');
      if (r.clientId !== clientId) throw new OAuthError('invalid_grant', 'Authorization code was issued to another client');
      const redirectUri = str('redirect_uri');
      if (redirectUri !== undefined && redirectUri !== r.redirectUri) throw new OAuthError('invalid_grant', 'redirect_uri does not match the authorization request');
      const resource = str('resource');
      if (resource !== undefined && !sameResource(resource, r.resource)) throw new OAuthError('invalid_target', 'resource does not match the authorization request');
      if (!pkceMatches(verifier, r.codeChallenge)) throw new OAuthError('invalid_grant', 'code_verifier does not match the code_challenge');

      const [client] = await tx.select().from(oauthClients).where(eq(oauthClients.id, r.clientId)).limit(1);
      const scope = r.allowWrites ? `${SCOPE_READ} ${SCOPE_WRITE}` : SCOPE_READ;
      const [grant] = await tx
        .insert(oauthGrants)
        .values({ userId: r.userId, clientId: r.clientId, clientName: client?.name ?? 'AI app', allowWrites: !!r.allowWrites, scope, resource: r.resource })
        .returning();
      await tx.update(oauthAuthorizationRequests).set({ usedAt: new Date(), grantId: grant.id }).where(eq(oauthAuthorizationRequests.id, r.id));
      return { tokens: await this.issueTokens(tx, grant.id, scope) };
    });

    if ('tokens' in result) return result.tokens;
    // A code used twice may have been stolen: end whatever the first use created (OAuth 2.1 §4.1.3).
    if (result.reusedGrantId) await this.dbs.tx((tx) => this.revokeGrant(tx, result.reusedGrantId!, 'CODE_REUSED'));
    this.logger.warn(`Authorization code reused for request ${result.requestId}; grant revoked`);
    throw new OAuthError('invalid_grant', 'Authorization code was already used');
  }

  private async refresh(str: (k: string) => string | undefined) {
    const token = str('refresh_token');
    const clientId = str('client_id');
    if (!token || !clientId) throw new OAuthError('invalid_request', 'refresh_token and client_id are required');

    const result = await this.dbs.tx(async (tx) => {
      const [row] = await tx
        .select({ t: oauthTokens, g: oauthGrants })
        .from(oauthTokens)
        .innerJoin(oauthGrants, eq(oauthGrants.id, oauthTokens.grantId))
        .where(and(eq(oauthTokens.tokenHash, sha256(token)), eq(oauthTokens.kind, 'refresh')))
        .for('update')
        .limit(1);
      if (!row || row.g.revokedAt) throw new OAuthError('invalid_grant', 'Refresh token is invalid or revoked');
      if (row.g.clientId !== clientId) throw new OAuthError('invalid_grant', 'Refresh token was issued to another client');
      // Handled after this transaction: throwing here would roll the revocation back.
      if (row.t.rotatedAt) return { reusedGrantId: row.g.id };
      if (row.t.expiresAt < new Date()) throw new OAuthError('invalid_grant', 'Refresh token has expired');

      await tx.update(oauthTokens).set({ rotatedAt: new Date() }).where(eq(oauthTokens.id, row.t.id));
      // Keep rotated refresh tokens until they expire (for reuse detection); drop expired rows.
      await tx.delete(oauthTokens).where(and(eq(oauthTokens.grantId, row.g.id), lt(oauthTokens.expiresAt, new Date())));
      return { tokens: await this.issueTokens(tx, row.g.id, row.g.scope) };
    });

    if ('tokens' in result) return result.tokens;
    // Refresh tokens rotate; presenting a replaced one means it leaked, so the whole grant ends.
    await this.dbs.tx((tx) => this.revokeGrant(tx, result.reusedGrantId, 'REFRESH_REUSED'));
    this.logger.warn(`Rotated refresh token reused for grant ${result.reusedGrantId}; grant revoked`);
    throw new OAuthError('invalid_grant', 'Refresh token was already used');
  }

  private async issueTokens(tx: Tx, grantId: string, scope: string) {
    const access = `${OAUTH_ACCESS_PREFIX}${generateToken()}`;
    const refresh = `${OAUTH_REFRESH_PREFIX}${generateToken()}`;
    await tx.insert(oauthTokens).values([
      { grantId, kind: 'access', tokenHash: sha256(access), expiresAt: new Date(Date.now() + ACCESS_TTL_SECONDS * 1000) },
      { grantId, kind: 'refresh', tokenHash: sha256(refresh), expiresAt: addDays(new Date(), REFRESH_TTL_DAYS) },
    ]);
    return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL_SECONDS, refresh_token: refresh, scope };
  }

  private async revokeGrant(tx: Tx, grantId: string, reason: string) {
    await tx.update(oauthGrants).set({ revokedAt: new Date(), revokedReason: reason }).where(and(eq(oauthGrants.id, grantId), isNull(oauthGrants.revokedAt)));
  }

  /* ───────────── Connected apps ───────────── */

  async listGrants(actor: Actor) {
    await this.flags.require('mcp_access');
    const rows = await this.dbs.read((db) =>
      db
        .select()
        .from(oauthGrants)
        .where(and(eq(oauthGrants.userId, actor.userId), isNull(oauthGrants.revokedAt)))
        .orderBy(desc(oauthGrants.createdAt)),
    );
    return rows.map((g) => ({ grantId: g.id, appName: g.clientName, allowWrites: g.allowWrites, lastUsedAt: g.lastUsedAt, createdAt: g.createdAt }));
  }

  async disconnect(actor: Actor, grantId: string): Promise<void> {
    const revoked = await this.dbs.tx((tx) =>
      tx
        .update(oauthGrants)
        .set({ revokedAt: new Date(), revokedReason: 'USER_REVOKED' })
        .where(and(eq(oauthGrants.id, grantId), eq(oauthGrants.userId, actor.userId), isNull(oauthGrants.revokedAt)))
        .returning({ id: oauthGrants.id }),
    );
    if (!revoked.length) throw new AppError('NOT_FOUND', 'Connected app not found');
  }
}

/** PKCE S256: BASE64URL(SHA256(code_verifier)) must equal the code_challenge (RFC 7636 §4.6). */
function pkceMatches(verifier: string, challenge: string): boolean {
  const computed = Buffer.from(createHash('sha256').update(verifier).digest('base64url'));
  const expected = Buffer.from(challenge);
  return computed.length === expected.length && timingSafeEqual(computed, expected);
}

function withParams(uri: string, params: Record<string, string>): string {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u.toString();
}

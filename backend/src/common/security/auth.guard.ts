import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { DbService } from '../../db/db.service';
import { apiTokens, oauthGrants, oauthTokens, refreshSessions, users } from '../../db/schema';
import { requestContext, type Actor, type PlatformRole } from '../context/request-context';
import { AppError } from '../errors/app-error';
import { ALLOW_API_TOKEN, API_TOKEN_PREFIX, AuthedRequest, IS_PUBLIC, ROLES } from './decorators';
import { bearerChallenge, OAUTH_ACCESS_PREFIX, oauthUrls, sameResource, SCOPE_WRITE } from './oauth-config';
import { sha256 } from './tokens';
import { JwtService } from './jwt.service';

/** Usage timestamps are written at most once a minute so a busy client does not write on every call. */
const TOUCH_MS = 60_000;

/**
 * Global guard. Verifies the bearer token, then confirms the session is not revoked and the
 * user is still active, so logout-all, deactivation and company suspension take effect at
 * once rather than when the 10-minute token expires.
 *
 * Routes marked @AllowApiToken (the MCP endpoint) also accept personal access tokens and OAuth
 * access tokens from AI apps, and answer 401 with a WWW-Authenticate challenge that points the
 * app at our OAuth metadata.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly dbs: DbService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets);
    const allowsTokens = this.reflector.getAllAndOverride<boolean>(ALLOW_API_TOKEN, targets);
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const unauthenticated = (detail?: string, invalid = false) =>
      new AppError('UNAUTHENTICATED', detail, undefined, undefined, allowsTokens ? { 'WWW-Authenticate': bearerChallenge(invalid ? 'invalid_token' : undefined) } : undefined);

    const header = req.header('authorization');
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : undefined;

    if (!token) {
      if (isPublic) return true;
      throw unauthenticated();
    }

    if (token.startsWith(API_TOKEN_PREFIX) || token.startsWith(OAUTH_ACCESS_PREFIX)) {
      if (!allowsTokens) throw new AppError('UNAUTHENTICATED', 'API tokens only work on the MCP endpoint');
      const actor = token.startsWith(API_TOKEN_PREFIX) ? await this.actorForApiToken(token) : await this.actorForOAuthToken(token);
      if (!actor) throw unauthenticated('Token is invalid, expired or revoked', true);
      req.actor = actor;
      requestContext.setActor(req.actor);
      const allowed = this.reflector.getAllAndOverride<PlatformRole[] | undefined>(ROLES, targets);
      if (allowed?.length && !allowed.includes(req.actor.role)) throw new AppError('FORBIDDEN');
      return true;
    }

    const claims = await this.jwt.verify(token);
    if (!claims) {
      if (isPublic) return true;
      throw unauthenticated('Access token is invalid or expired', true);
    }

    const [row] = await this.dbs.read((db) =>
      db
        .select({ email: users.email, role: users.role, status: users.status })
        .from(refreshSessions)
        .innerJoin(users, eq(users.id, refreshSessions.userId))
        .where(
          and(eq(refreshSessions.id, claims.sid), eq(refreshSessions.userId, claims.sub), isNull(refreshSessions.revokedAt)),
        )
        .limit(1),
    );
    if (!row || row.status !== 'ACTIVE') {
      if (isPublic) return true;
      throw unauthenticated('Session is no longer valid', true);
    }

    req.actor = { userId: claims.sub, role: row.role, sessionId: claims.sid, email: row.email };
    requestContext.setActor(req.actor);

    const roles = this.reflector.getAllAndOverride<PlatformRole[] | undefined>(ROLES, targets);
    if (roles?.length && !roles.includes(row.role)) throw new AppError('FORBIDDEN');
    return true;
  }

  /** A live personal access token acts as its owner while the owner's account is active. */
  private async actorForApiToken(token: string): Promise<Actor | null> {
    const [row] = await this.dbs.read((db) =>
      db
        .select({ id: apiTokens.id, allowWrites: apiTokens.allowWrites, lastUsedAt: apiTokens.lastUsedAt, userId: users.id, email: users.email, role: users.role, status: users.status })
        .from(apiTokens)
        .innerJoin(users, eq(users.id, apiTokens.userId))
        .where(and(eq(apiTokens.tokenHash, sha256(token)), isNull(apiTokens.revokedAt), gt(apiTokens.expiresAt, new Date())))
        .limit(1),
    );
    if (!row || row.status !== 'ACTIVE') return null;
    if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > TOUCH_MS) {
      await this.dbs.read((db) => db.update(apiTokens).set({ lastUsedAt: new Date() }).where(eq(apiTokens.id, row.id)));
    }
    return { userId: row.userId, role: row.role, sessionId: row.id, email: row.email, apiToken: { id: row.id, allowWrites: row.allowWrites } };
  }

  /**
   * An OAuth access token from an AI app acts as the user who approved it, while the approval
   * (grant) stands and the token was issued for this MCP server (RFC 8707 audience check).
   */
  private async actorForOAuthToken(token: string): Promise<Actor | null> {
    const [row] = await this.dbs.read((db) =>
      db
        .select({
          grantId: oauthGrants.id,
          scope: oauthGrants.scope,
          resource: oauthGrants.resource,
          lastUsedAt: oauthGrants.lastUsedAt,
          userId: users.id,
          email: users.email,
          role: users.role,
          status: users.status,
        })
        .from(oauthTokens)
        .innerJoin(oauthGrants, eq(oauthGrants.id, oauthTokens.grantId))
        .innerJoin(users, eq(users.id, oauthGrants.userId))
        .where(
          and(
            eq(oauthTokens.tokenHash, sha256(token)),
            eq(oauthTokens.kind, 'access'),
            gt(oauthTokens.expiresAt, new Date()),
            isNull(oauthGrants.revokedAt),
          ),
        )
        .limit(1),
    );
    if (!row || row.status !== 'ACTIVE' || !sameResource(row.resource, oauthUrls().resource)) return null;
    if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > TOUCH_MS) {
      await this.dbs.read((db) => db.update(oauthGrants).set({ lastUsedAt: new Date() }).where(eq(oauthGrants.id, row.grantId)));
    }
    const allowWrites = row.scope.split(' ').includes(SCOPE_WRITE);
    return { userId: row.userId, role: row.role, sessionId: row.grantId, email: row.email, apiToken: { id: row.grantId, allowWrites } };
  }
}

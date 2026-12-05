import { Injectable } from '@nestjs/common';
import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import type { CookieOptions, Request, Response } from 'express';
import { requestContext } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { ACCESS_TOKEN_TTL_SECONDS, JwtService } from '../../common/security/jwt.service';
import { addDays, generateToken, sha256 } from '../../common/security/tokens';
import { env } from '../../config/env';
import { DbService, Queryable } from '../../db/db.service';
import { refreshSessions, refreshTokens, users } from '../../db/schema';
import { EmailService } from '../email/email.service';
import { PlatformSettingsService } from '../settings/platform-settings.service';

const SESSION_ABSOLUTE_DAYS = 30;

type UserRow = typeof users.$inferSelect;

export interface SignedIn {
  accessToken: string;
  expiresIn: number;
  user: { id: string; email: string; name: string; role: UserRow['role']; emailVerified: boolean };
}

/**
 * Refresh sessions (PRD §6.1): opaque refresh token in an HttpOnly SameSite=Strict cookie,
 * rotated on every refresh, 30-day absolute life, idle cut-off from platform settings,
 * and whole-session revocation when a rotated token is replayed.
 */
@Injectable()
export class SessionService {
  constructor(
    private readonly dbs: DbService,
    private readonly jwt: JwtService,
    private readonly email: EmailService,
    private readonly settings: PlatformSettingsService,
  ) {}

  static cookieName(): string {
    // __Host- requires Secure; plain-http local development falls back to a normal name.
    return env().COOKIE_SECURE ? '__Host-refresh' : 'refresh';
  }

  readCookie(req: Request): string | undefined {
    const value = (req.cookies as Record<string, string> | undefined)?.[SessionService.cookieName()];
    return typeof value === 'string' && value.length > 0 ? value : undefined;
  }

  private cookieOptions(maxAgeMs: number): CookieOptions {
    return { httpOnly: true, secure: env().COOKIE_SECURE, sameSite: 'strict', path: '/', maxAge: maxAgeMs };
  }

  clearCookie(res: Response): void {
    res.clearCookie(SessionService.cookieName(), { ...this.cookieOptions(0), maxAge: undefined });
  }

  /** Creates a session for a user who just proved who they are, sets the cookie, returns the access token. */
  async start(q: Queryable, user: UserRow, res: Response): Promise<SignedIn> {
    const ctx = requestContext.get();
    const now = new Date();
    const absoluteExpiresAt = addDays(now, SESSION_ABSOLUTE_DAYS);
    const userAgent = ctx?.userAgent ?? '';
    const ip = ctx?.ip ?? '';

    const [{ known }] = await q
      .select({ known: sql<number>`count(*)::int` })
      .from(refreshSessions)
      .where(and(eq(refreshSessions.userId, user.id), eq(refreshSessions.userAgent, userAgent)));
    const [{ any }] = await q
      .select({ any: sql<number>`count(*)::int` })
      .from(refreshSessions)
      .where(eq(refreshSessions.userId, user.id));

    const [session] = await q
      .insert(refreshSessions)
      .values({ userId: user.id, userAgent, ip, absoluteExpiresAt })
      .returning({ id: refreshSessions.id });

    const refreshToken = generateToken();
    await q.insert(refreshTokens).values({ sessionId: session.id, tokenHash: sha256(refreshToken) });

    if (any > 0 && known === 0) {
      await this.email.enqueue(q, {
        to: user.email,
        userId: user.id,
        category: 'SECURITY',
        template: 'new_device_login',
        payload: { device: userAgent.slice(0, 160), ip },
      });
    }

    res.cookie(SessionService.cookieName(), refreshToken, this.cookieOptions(absoluteExpiresAt.getTime() - now.getTime()));
    return this.signedIn(user, session.id);
  }

  async signedIn(user: UserRow, sessionId: string): Promise<SignedIn> {
    const accessToken = await this.jwt.sign({ sub: user.id, role: user.role, sid: sessionId });
    return {
      accessToken,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      user: { id: user.id, email: user.email, name: user.name, role: user.role, emailVerified: !!user.emailVerifiedAt },
    };
  }

  /** POST /auth/refresh. */
  async refresh(req: Request, res: Response): Promise<SignedIn> {
    const presented = this.readCookie(req);
    if (!presented) throw new AppError('UNAUTHENTICATED', 'No refresh session');
    const { idleSessionTimeoutMinutes } = await this.settings.get();
    const ctx = requestContext.get();

    // Reuse handling must commit even though the request fails, so it is decided first
    // and the error is thrown after the transaction.
    const outcome = await this.dbs.tx(async (tx) => {
      const [found] = await tx
        .select({ token: refreshTokens, session: refreshSessions, user: users })
        .from(refreshTokens)
        .innerJoin(refreshSessions, eq(refreshSessions.id, refreshTokens.sessionId))
        .innerJoin(users, eq(users.id, refreshSessions.userId))
        .where(eq(refreshTokens.tokenHash, sha256(presented)))
        .limit(1)
        .for('update', { of: refreshSessions });
      if (!found) return { error: 'UNAUTHENTICATED' as const };
      const { token, session, user } = found;
      const now = new Date();

      if (session.revokedAt) return { error: 'REFRESH_TOKEN_EXPIRED' as const };

      if (token.rotatedAt) {
        await this.revokeSessions(tx, user.id, 'REFRESH_TOKEN_REUSED', session.id);
        await this.email.enqueue(tx, {
          to: user.email,
          userId: user.id,
          category: 'SECURITY',
          template: 'refresh_token_reused',
          payload: { ip: ctx?.ip ?? '' },
        });
        return { error: 'REFRESH_TOKEN_REUSED' as const };
      }

      const idleMs = idleSessionTimeoutMinutes * 60_000;
      if (session.absoluteExpiresAt <= now || now.getTime() - session.lastUsedAt.getTime() > idleMs) {
        await this.revokeSessions(tx, user.id, 'EXPIRED', session.id);
        return { error: 'REFRESH_TOKEN_EXPIRED' as const };
      }
      if (user.status !== 'ACTIVE') {
        await this.revokeSessions(tx, user.id, 'USER_INACTIVE', session.id);
        return { error: 'REFRESH_TOKEN_EXPIRED' as const };
      }

      await tx.update(refreshTokens).set({ rotatedAt: now }).where(eq(refreshTokens.id, token.id));
      const next = generateToken();
      await tx.insert(refreshTokens).values({ sessionId: session.id, tokenHash: sha256(next) });
      await tx
        .update(refreshSessions)
        .set({ lastUsedAt: now, ip: ctx?.ip ?? session.ip })
        .where(eq(refreshSessions.id, session.id));

      return { user, sessionId: session.id, next, absoluteExpiresAt: session.absoluteExpiresAt };
    });

    if ('error' in outcome) {
      this.clearCookie(res);
      throw new AppError(outcome.error!);
    }
    res.cookie(
      SessionService.cookieName(),
      outcome.next,
      this.cookieOptions(outcome.absoluteExpiresAt.getTime() - Date.now()),
    );
    return this.signedIn(outcome.user, outcome.sessionId);
  }

  /**
   * Revokes sessions. With `onlySessionId` only that one; with `exceptSessionId` all but that one;
   * otherwise every session of the user.
   */
  async revokeSessions(
    q: Queryable,
    userId: string,
    reason: string,
    onlySessionId?: string,
    exceptSessionId?: string,
  ): Promise<void> {
    const conditions = [eq(refreshSessions.userId, userId), isNull(refreshSessions.revokedAt)];
    if (onlySessionId) conditions.push(eq(refreshSessions.id, onlySessionId));
    if (exceptSessionId) conditions.push(ne(refreshSessions.id, exceptSessionId));
    await q
      .update(refreshSessions)
      .set({ revokedAt: new Date(), revokedReason: reason })
      .where(and(...conditions));
  }
}

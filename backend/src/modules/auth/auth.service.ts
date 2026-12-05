import { Injectable } from '@nestjs/common';
import { and, desc, eq, gt, inArray, isNotNull, isNull } from 'drizzle-orm';
import type { Response } from 'express';
import type { Actor } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { PasswordService } from '../../common/security/password.service';
import { addMinutes } from '../../common/security/tokens';
import { DbService, Tx } from '../../db/db.service';
import { companies, companyDomains, companyMemberships, refreshSessions, users } from '../../db/schema';
import { EmailService } from '../email/email.service';
import { NotificationsService } from '../notifications/notifications.service';
import { StudentProfileService } from '../students/student-profile.service';
import { OneTimeTokenService } from './one-time-token.service';
import { SessionService, SignedIn } from './session.service';

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;

@Injectable()
export class AuthService {
  constructor(
    private readonly dbs: DbService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly tokens: OneTimeTokenService,
    private readonly email: EmailService,
    private readonly notifications: NotificationsService,
    private readonly profiles: StudentProfileService,
  ) {}

  // ───────────── login ─────────────

  async login(email: string, password: string, res: Response): Promise<SignedIn> {
    const [user] = await this.dbs.read((db) => db.select().from(users).where(eq(users.email, email)).limit(1));
    if (!user || !user.passwordHash) {
      await this.passwords.verifyDummy(password);
      throw new AppError('INVALID_CREDENTIALS');
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) throw this.lockedError(user.lockedUntil);

    const ok = await this.passwords.verify(user.passwordHash, password);

    const outcome = await this.dbs.tx(async (tx) => {
      if (!ok) {
        const failed = user.failedLoginCount + 1;
        const lock = failed >= MAX_FAILED_LOGINS;
        const lockedUntil = lock ? addMinutes(now, LOCK_MINUTES) : null;
        await tx
          .update(users)
          .set({ failedLoginCount: lock ? 0 : failed, lockedUntil })
          .where(eq(users.id, user.id));
        return { error: lock ? this.lockedError(lockedUntil!) : new AppError('INVALID_CREDENTIALS') };
      }
      if (user.status === 'DEACTIVATED') return { error: new AppError('FORBIDDEN', 'This account is deactivated') };
      if (!user.emailVerifiedAt) return { error: new AppError('EMAIL_NOT_VERIFIED') };
      if (user.status !== 'ACTIVE') return { error: new AppError('INVALID_CREDENTIALS') };

      await tx
        .update(users)
        .set({ failedLoginCount: 0, lockedUntil: null, lastLoginAt: now })
        .where(eq(users.id, user.id));
      return { signedIn: await this.sessions.start(tx, user, res) };
    });

    if (outcome.error) throw outcome.error;
    return outcome.signedIn!;
  }

  private lockedError(until: Date): AppError {
    const retryAfter = Math.max(1, Math.ceil((until.getTime() - Date.now()) / 1000));
    return new AppError(
      'ACCOUNT_LOCKED',
      'Too many failed sign-in attempts; try again later',
      { lockedUntil: until.toISOString() },
      undefined,
      { 'Retry-After': String(retryAfter) },
    );
  }

  // ───────────── sessions (P1, PRD §8.3) ─────────────

  async listSessions(actor: Actor) {
    const rows = await this.dbs.read((db) =>
      db
        .select()
        .from(refreshSessions)
        .where(and(eq(refreshSessions.userId, actor.userId), isNull(refreshSessions.revokedAt), gt(refreshSessions.absoluteExpiresAt, new Date())))
        .orderBy(desc(refreshSessions.lastUsedAt)),
    );
    return rows.map((r) => ({
      sessionId: r.id,
      device: r.userAgent || null,
      ip: r.ip || null,
      createdAt: r.createdAt,
      lastUsedAt: r.lastUsedAt,
      current: r.id === actor.sessionId,
    }));
  }

  async revokeSession(actor: Actor, sessionId: string, res: Response): Promise<void> {
    const revoked = await this.dbs.tx(async (tx) => {
      const [own] = await tx
        .select({ id: refreshSessions.id })
        .from(refreshSessions)
        .where(and(eq(refreshSessions.id, sessionId), eq(refreshSessions.userId, actor.userId), isNull(refreshSessions.revokedAt)))
        .limit(1);
      if (!own) return false;
      await this.sessions.revokeSessions(tx, actor.userId, 'USER_REVOKED', sessionId);
      return true;
    });
    if (!revoked) throw new AppError('NOT_FOUND', 'Session not found');
    if (sessionId === actor.sessionId) this.sessions.clearCookie(res);
  }

  // ───────────── logout ─────────────

  async logout(actor: Actor, res: Response): Promise<void> {
    await this.dbs.tx((tx) => this.sessions.revokeSessions(tx, actor.userId, 'LOGOUT', actor.sessionId));
    this.sessions.clearCookie(res);
  }

  async logoutAll(actor: Actor, res: Response): Promise<void> {
    await this.dbs.tx(async (tx) => {
      await this.sessions.revokeSessions(tx, actor.userId, 'LOGOUT_ALL');
      await this.email.enqueue(tx, {
        to: actor.email,
        userId: actor.userId,
        category: 'SECURITY',
        template: 'sessions_revoked',
      });
    });
    this.sessions.clearCookie(res);
  }

  // ───────────── me ─────────────

  async me(actor: Actor) {
    const [user] = await this.dbs.read((db) => db.select().from(users).where(eq(users.id, actor.userId)).limit(1));
    if (!user) throw new AppError('UNAUTHENTICATED');

    const base = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      status: user.status,
      emailVerified: !!user.emailVerifiedAt,
    };

    if (user.role === 'COMPANY_USER') {
      const memberships = await this.dbs.read((db) =>
        db
          .select({
            companyId: companies.id,
            companyName: companies.name,
            companyStatus: companies.status,
            role: companyMemberships.role,
            status: companyMemberships.status,
          })
          .from(companyMemberships)
          .innerJoin(companies, eq(companies.id, companyMemberships.companyId))
          .where(eq(companyMemberships.userId, user.id)),
      );
      return { ...base, memberships, emailDomainStatus: await this.emailDomainStatus(user.email, memberships) };
    }

    if (user.role === 'STUDENT') {
      const completion = await this.dbs.read((db) => this.profiles.completionFor(db, user.id));
      return { ...base, profileCompletion: completion.percentage, completionLabel: completion.label };
    }
    return base;
  }

  /** PRD §3.4: "Company domain" badge when the email is on a verified domain of the user's company. */
  private async emailDomainStatus(
    email: string,
    memberships: Array<{ companyId: string }>,
  ): Promise<'COMPANY_DOMAIN' | 'PERSONAL_EMAIL'> {
    const domain = email.split('@')[1];
    if (!domain || memberships.length === 0) return 'PERSONAL_EMAIL';
    const [match] = await this.dbs.read((db) =>
      db
        .select({ id: companyDomains.id })
        .from(companyDomains)
        .where(
          and(
            eq(companyDomains.domain, domain),
            isNotNull(companyDomains.verifiedAt),
            inArray(
              companyDomains.companyId,
              memberships.map((m) => m.companyId),
            ),
          ),
        )
        .limit(1),
    );
    return match ? 'COMPANY_DOMAIN' : 'PERSONAL_EMAIL';
  }

  // ───────────── passwords ─────────────

  /** Always succeeds from the caller's view (generic 202) so emails cannot be probed. */
  async requestPasswordReset(email: string): Promise<void> {
    await this.dbs.tx(async (tx) => {
      const [user] = await tx.select().from(users).where(eq(users.email, email)).limit(1);
      if (!user || user.status !== 'ACTIVE') return;
      const { token } = await this.tokens.issue(tx, { purpose: 'PASSWORD_RESET', email, userId: user.id });
      await this.email.enqueue(tx, {
        to: email,
        userId: user.id,
        category: 'SECURITY',
        template: 'password_reset',
        payload: { token },
      });
    });
  }

  async confirmPasswordReset(token: string, newPassword: string): Promise<void> {
    await this.passwords.assertAcceptable(newPassword, 'newPassword');
    const passwordHash = await this.passwords.hash(newPassword);
    await this.dbs.tx(async (tx) => {
      const row = await this.tokens.consume(tx, 'PASSWORD_RESET', token);
      const [user] = await tx
        .update(users)
        .set({ passwordHash, passwordChangedAt: new Date(), failedLoginCount: 0, lockedUntil: null })
        .where(and(eq(users.id, row.userId!), eq(users.status, 'ACTIVE')))
        .returning();
      if (!user) throw new AppError('LINK_EXPIRED');
      await this.sessions.revokeSessions(tx, user.id, 'PASSWORD_RESET');
      await this.email.enqueue(tx, { to: user.email, userId: user.id, category: 'SECURITY', template: 'password_changed' });
    });
  }

  async changePassword(actor: Actor, currentPassword: string, newPassword: string): Promise<void> {
    const [user] = await this.dbs.read((db) => db.select().from(users).where(eq(users.id, actor.userId)).limit(1));
    if (!user?.passwordHash || !(await this.passwords.verify(user.passwordHash, currentPassword))) {
      throw new AppError('INVALID_CREDENTIALS', 'Current password is wrong');
    }
    if (currentPassword === newPassword) {
      throw AppError.validation([
        { field: 'newPassword', code: 'SAME_AS_CURRENT', message: 'New password must differ from the current one' },
      ]);
    }
    await this.passwords.assertAcceptable(newPassword, 'newPassword');
    const passwordHash = await this.passwords.hash(newPassword);
    await this.dbs.tx(async (tx) => {
      await tx.update(users).set({ passwordHash, passwordChangedAt: new Date() }).where(eq(users.id, user.id));
      await this.sessions.revokeSessions(tx, user.id, 'PASSWORD_CHANGED', undefined, actor.sessionId);
      await this.email.enqueue(tx, { to: user.email, userId: user.id, category: 'SECURITY', template: 'password_changed' });
    });
  }

  // ───────────── email verification (Company Admin, route A) ─────────────

  /**
   * Marks the email verified. For a Company Admin whose company is waiting in PENDING_ADMIN,
   * moves it to IN_REVIEW, or straight to ACTIVE when the invitation was pre-approved (PRD §3.2).
   */
  async confirmEmailVerification(token: string) {
    return this.dbs.tx(async (tx) => {
      const row = await this.tokens.consume(tx, 'EMAIL_VERIFICATION', token);
      const [user] = await tx
        .update(users)
        .set({ emailVerifiedAt: new Date() })
        .where(eq(users.id, row.userId!))
        .returning();
      if (!user) throw new AppError('LINK_EXPIRED');
      const companyStatus = await this.advancePendingCompany(tx, user.id);
      return { emailVerified: true, companyStatus };
    });
  }

  private async advancePendingCompany(tx: Tx, userId: string) {
    const [pending] = await tx
      .select({ id: companies.id, name: companies.name, preApproved: companies.preApproved, hr: companies.assignedPortalHrId })
      .from(companyMemberships)
      .innerJoin(companies, eq(companies.id, companyMemberships.companyId))
      .where(
        and(
          eq(companyMemberships.userId, userId),
          eq(companyMemberships.role, 'COMPANY_ADMIN'),
          eq(companies.status, 'PENDING_ADMIN'),
        ),
      )
      .limit(1);
    if (!pending) return null;

    const status = pending.preApproved ? 'ACTIVE' : 'IN_REVIEW';
    await tx.update(companies).set({ status }).where(eq(companies.id, pending.id));
    if (status === 'IN_REVIEW' && pending.hr) {
      await this.notifications.notify(tx, {
        userIds: [pending.hr],
        type: 'COMPANY_AWAITING_REVIEW',
        title: `${pending.name} is waiting for review`,
        body: `${pending.name} finished registration and needs your approval.`,
        data: { companyId: pending.id },
        link: `/admin/companies/${pending.id}`,
      });
    }
    return status;
  }

  /** Generic 202. Only re-sends to accounts that have a password and are not yet verified. */
  async resendEmailVerification(email: string): Promise<void> {
    await this.dbs.tx(async (tx) => {
      const [user] = await tx.select().from(users).where(eq(users.email, email)).limit(1);
      if (!user || user.emailVerifiedAt || !user.passwordHash || user.status === 'DEACTIVATED') return;
      const { token } = await this.tokens.issue(tx, { purpose: 'EMAIL_VERIFICATION', email, userId: user.id });
      await this.email.enqueue(tx, {
        to: email,
        userId: user.id,
        category: 'SECURITY',
        template: 'email_verification',
        payload: { token, name: user.name },
      });
    });
  }

  // ───────────── account activation (Route B admin, HiLabs HR) ─────────────

  async describeActivation(token: string) {
    const row = await this.dbs.read((db) => this.tokens.peek(db, 'ACCOUNT_ACTIVATION', token));
    const [user] = await this.dbs.read((db) => db.select().from(users).where(eq(users.id, row.userId!)).limit(1));
    if (!user || user.status !== 'PENDING_ACTIVATION') throw new AppError('LINK_EXPIRED');
    const [company] = await this.dbs.read((db) =>
      db
        .select({ name: companies.name })
        .from(companyMemberships)
        .innerJoin(companies, eq(companies.id, companyMemberships.companyId))
        .where(eq(companyMemberships.userId, user.id))
        .limit(1),
    );
    return {
      email: user.email,
      name: user.name,
      role: user.role,
      companyName: company?.name ?? null,
      expiresAt: row.expiresAt.toISOString(),
    };
  }

  async activateAccount(token: string, password: string, res: Response): Promise<SignedIn> {
    await this.passwords.assertAcceptable(password);
    const passwordHash = await this.passwords.hash(password);
    return this.dbs.tx(async (tx) => {
      const row = await this.tokens.consume(tx, 'ACCOUNT_ACTIVATION', token);
      const now = new Date();
      const [user] = await tx
        .update(users)
        .set({ passwordHash, status: 'ACTIVE', emailVerifiedAt: now, passwordChangedAt: now, lastLoginAt: now })
        .where(and(eq(users.id, row.userId!), eq(users.status, 'PENDING_ACTIVATION')))
        .returning();
      if (!user) throw new AppError('LINK_EXPIRED');
      return this.sessions.start(tx, user, res);
    });
  }
}

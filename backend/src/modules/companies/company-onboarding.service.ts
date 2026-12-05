import { Injectable } from '@nestjs/common';
import { and, count, eq, gt, ilike, inArray, SQL, sql } from 'drizzle-orm';
import type { Actor } from '../../common/context/request-context';
import { audit } from '../../common/audit/audit';
import { AppError } from '../../common/errors/app-error';
import { Keyset } from '../../common/http/paging';
import { CompanyAccessService } from '../../common/security/company-access.service';
import { PasswordService } from '../../common/security/password.service';
import { addDays, generateToken, sha256 } from '../../common/security/tokens';
import { DbService, Tx } from '../../db/db.service';
import {
  companies,
  companyDomains,
  companyMemberships,
  companyRegistrationInvitations,
  companyStatus,
  contactRevealStage,
  refreshSessions,
  users,
  type TalentScope,
  type VerificationChecklist,
} from '../../db/schema';
import { OneTimeTokenService } from '../auth/one-time-token.service';
import { SessionService } from '../auth/session.service';
import { EmailService } from '../email/email.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PlatformSettingsService } from '../settings/platform-settings.service';
import { companyStaffView, insertDomains, memberIds, normalizeDomains } from './company-helpers';

type Invitation = typeof companyRegistrationInvitations.$inferSelect;
type CompanyStatus = (typeof companyStatus.enumValues)[number];

function invitationView(i: Invitation) {
  const expired = i.status === 'PENDING' && i.expiresAt <= new Date();
  return {
    invitationId: i.id,
    proposedCompanyName: i.proposedCompanyName,
    contactEmail: i.contactEmail,
    preApproved: i.preApproved,
    note: i.note,
    status: expired ? 'EXPIRED' : i.status,
    expiresAt: i.expiresAt,
    companyId: i.companyId,
    createdBy: i.createdBy,
    createdAt: i.createdAt,
    acceptedAt: i.acceptedAt,
    revokedAt: i.revokedAt,
    extendedAt: i.extendedAt,
  };
}

@Injectable()
export class CompanyOnboardingService {
  constructor(
    private readonly dbs: DbService,
    private readonly access: CompanyAccessService,
    private readonly passwords: PasswordService,
    private readonly settings: PlatformSettingsService,
    private readonly tokens: OneTimeTokenService,
    private readonly sessions: SessionService,
    private readonly email: EmailService,
    private readonly notifications: NotificationsService,
  ) {}

  // ───────────── Route A: invitation link (PRD §3.2, §8.5) ─────────────

  async createInvitation(actor: Actor, input: { proposedCompanyName: string; contactEmail: string; preApproved: boolean; note?: string }) {
    const ttl = (await this.settings.get()).companyInvitationTtlDays;
    const token = generateToken();
    return this.dbs.tx(async (tx) => {
      const [inv] = await tx
        .insert(companyRegistrationInvitations)
        .values({
          proposedCompanyName: input.proposedCompanyName,
          contactEmail: input.contactEmail,
          preApproved: input.preApproved,
          note: input.note ?? null,
          tokenHash: sha256(token),
          expiresAt: addDays(new Date(), ttl),
          createdBy: actor.userId,
        })
        .returning();
      await this.sendInvitation(tx, inv, token);
      return { invitationId: inv.id, status: inv.status, expiresAt: inv.expiresAt };
    });
  }

  private sendInvitation(tx: Tx, inv: Invitation, token: string) {
    return this.email.enqueue(tx, {
      to: inv.contactEmail,
      category: 'SECURITY',
      template: 'company_registration_invitation',
      payload: { token, companyName: inv.proposedCompanyName, expiresAt: inv.expiresAt.toISOString().slice(0, 10) },
    });
  }

  async listInvitations(actor: Actor, q: { status?: 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED'; limit: number; cursor?: string }) {
    const ks = new Keyset(companyRegistrationInvitations.createdAt, companyRegistrationInvitations.id, q.cursor);
    const now = new Date();
    const statusFilter: SQL | undefined =
      q.status === 'EXPIRED'
        ? and(eq(companyRegistrationInvitations.status, 'PENDING'), sql`${companyRegistrationInvitations.expiresAt} <= ${now}`)
        : q.status === 'PENDING'
          ? and(eq(companyRegistrationInvitations.status, 'PENDING'), gt(companyRegistrationInvitations.expiresAt, now))
          : q.status
            ? eq(companyRegistrationInvitations.status, q.status)
            : undefined;
    const rows = await this.dbs.read((db) =>
      db
        .select()
        .from(companyRegistrationInvitations)
        .where(
          and(
            ks.where(),
            statusFilter,
            actor.role === 'PORTAL_HR' ? eq(companyRegistrationInvitations.createdBy, actor.userId) : undefined,
          ),
        )
        .orderBy(...ks.orderBy())
        .limit(q.limit + 1),
    );
    return ks.page(rows, q.limit, (r) => ({ v: r.createdAt, id: r.id })).map(invitationView);
  }

  private async ownInvitation(tx: Tx, actor: Actor, invitationId: string): Promise<Invitation> {
    const [inv] = await tx
      .select()
      .from(companyRegistrationInvitations)
      .where(eq(companyRegistrationInvitations.id, invitationId))
      .for('update')
      .limit(1);
    if (!inv || (actor.role === 'PORTAL_HR' && inv.createdBy !== actor.userId)) throw new AppError('NOT_FOUND', 'Invitation not found');
    return inv;
  }

  async revokeInvitation(actor: Actor, invitationId: string) {
    return this.dbs.tx(async (tx) => {
      const inv = await this.ownInvitation(tx, actor, invitationId);
      if (inv.status !== 'PENDING') throw new AppError('INVALID_TRANSITION', `Invitation is ${inv.status}`);
      const [row] = await tx
        .update(companyRegistrationInvitations)
        .set({ status: 'REVOKED', revokedAt: new Date(), revokedBy: actor.userId })
        .where(eq(companyRegistrationInvitations.id, inv.id))
        .returning();
      return invitationView(row);
    });
  }

  /** P1: a fresh expiry (and link) for one invitation. The old link stops working. */
  async extendInvitation(actor: Actor, invitationId: string) {
    const ttl = (await this.settings.get()).companyInvitationTtlDays;
    const token = generateToken();
    return this.dbs.tx(async (tx) => {
      const inv = await this.ownInvitation(tx, actor, invitationId);
      if (inv.status !== 'PENDING') throw new AppError('INVALID_TRANSITION', `Invitation is ${inv.status}`);
      const [row] = await tx
        .update(companyRegistrationInvitations)
        .set({ expiresAt: addDays(new Date(), ttl), extendedAt: new Date(), tokenHash: sha256(token) })
        .where(eq(companyRegistrationInvitations.id, inv.id))
        .returning();
      await this.sendInvitation(tx, row, token);
      return invitationView(row);
    });
  }

  private async liveInvitation(tx: Tx | DbService['db'], token: string, lock = false): Promise<Invitation> {
    const query = tx
      .select()
      .from(companyRegistrationInvitations)
      .where(
        and(
          eq(companyRegistrationInvitations.tokenHash, sha256(token)),
          eq(companyRegistrationInvitations.status, 'PENDING'),
          gt(companyRegistrationInvitations.expiresAt, new Date()),
        ),
      )
      .limit(1);
    const [inv] = lock ? await query.for('update') : await query;
    if (!inv) throw new AppError('LINK_EXPIRED');
    return inv;
  }

  async describeInvitation(token: string) {
    const inv = await this.liveInvitation(this.dbs.db, token);
    return { proposedCompanyName: inv.proposedCompanyName, contactEmail: inv.contactEmail, expiresAt: inv.expiresAt };
  }

  async register(input: {
    invitationToken: string;
    name: string;
    website: string;
    location: string;
    linkedinUrl?: string | null;
    gstin?: string | null;
    emailDomains: string[];
    adminName: string;
    adminEmail: string;
    adminPassword: string;
  }) {
    const domains = normalizeDomains(input.emailDomains);
    await this.passwords.assertAcceptable(input.adminPassword, 'adminPassword');
    const passwordHash = await this.passwords.hash(input.adminPassword);

    return this.dbs.tx(async (tx) => {
      const inv = await this.liveInvitation(tx, input.invitationToken, true);
      const [taken] = await tx.select({ id: users.id }).from(users).where(eq(users.email, input.adminEmail)).limit(1);
      if (taken) throw new AppError('CONFLICT', 'An account with this admin email already exists');

      const verified = input.adminEmail === inv.contactEmail;
      const status: CompanyStatus = verified ? (inv.preApproved ? 'ACTIVE' : 'IN_REVIEW') : 'PENDING_ADMIN';
      const now = new Date();
      const [admin] = await tx
        .insert(users)
        .values({
          email: input.adminEmail,
          passwordHash,
          role: 'COMPANY_USER',
          status: 'ACTIVE',
          name: input.adminName,
          emailVerifiedAt: verified ? now : null,
          passwordChangedAt: now,
        })
        .returning();
      const [company] = await tx
        .insert(companies)
        .values({
          name: input.name,
          website: input.website,
          location: input.location,
          linkedinUrl: input.linkedinUrl ?? null,
          gstin: input.gstin ?? null,
          status,
          onboardingRoute: 'INVITE_LINK',
          registrationInvitationId: inv.id,
          preApproved: inv.preApproved,
          assignedPortalHrId: inv.createdBy,
          verificationNote: inv.note,
          createdBy: admin.id,
        })
        .returning();
      await insertDomains(tx, company.id, domains);
      await tx.insert(companyMemberships).values({ companyId: company.id, userId: admin.id, role: 'COMPANY_ADMIN', status: 'ACTIVE' });
      await tx
        .update(companyRegistrationInvitations)
        .set({ status: 'ACCEPTED', acceptedAt: now, companyId: company.id })
        .where(eq(companyRegistrationInvitations.id, inv.id));

      if (!verified) {
        const { token } = await this.tokens.issue(tx, { purpose: 'EMAIL_VERIFICATION', email: admin.email, userId: admin.id });
        await this.email.enqueue(tx, {
          to: admin.email,
          userId: admin.id,
          category: 'SECURITY',
          template: 'email_verification',
          payload: { token, name: admin.name },
        });
      } else if (status === 'IN_REVIEW') {
        await this.notifications.notify(tx, {
          userIds: [inv.createdBy],
          type: 'COMPANY_AWAITING_REVIEW',
          title: 'Company awaiting review',
          body: `${company.name} finished registration and is waiting for your approval.`,
          data: { companyId: company.id },
          link: `/admin/companies/${company.id}`,
        });
      }
      return { companyId: company.id, status, adminEmailVerificationRequired: !verified };
    });
  }

  // ───────────── Route B: HiLabs creates the company ─────────────

  async createCompany(
    actor: Actor,
    input: {
      name: string;
      website?: string;
      location?: string;
      linkedinUrl?: string;
      gstin?: string;
      emailDomains: string[];
      admin: { name: string; email: string };
      verificationChecklist: VerificationChecklist;
      note?: string;
      assignedPortalHrId?: string;
    },
  ) {
    const domains = normalizeDomains(input.emailDomains);
    return this.dbs.tx(async (tx) => {
      const [taken] = await tx.select({ id: users.id }).from(users).where(eq(users.email, input.admin.email)).limit(1);
      if (taken) throw new AppError('CONFLICT', 'An account with this admin email already exists');
      const assigned = actor.role === 'PORTAL_HR' ? actor.userId : (input.assignedPortalHrId ?? null);
      if (assigned && assigned !== actor.userId) await this.assertPortalHr(tx, assigned);

      const [admin] = await tx
        .insert(users)
        .values({ email: input.admin.email, role: 'COMPANY_USER', status: 'PENDING_ACTIVATION', name: input.admin.name })
        .returning();
      const now = new Date();
      const [company] = await tx
        .insert(companies)
        .values({
          name: input.name,
          website: input.website ?? null,
          location: input.location ?? null,
          linkedinUrl: input.linkedinUrl ?? null,
          gstin: input.gstin ?? null,
          status: 'ACTIVE',
          onboardingRoute: 'HILABS_CREATED',
          assignedPortalHrId: assigned,
          verificationChecklist: input.verificationChecklist,
          verificationNote: input.note ?? null,
          decidedBy: actor.userId,
          decidedAt: now,
          createdBy: actor.userId,
        })
        .returning();
      await insertDomains(tx, company.id, domains);
      await tx.insert(companyMemberships).values({ companyId: company.id, userId: admin.id, role: 'COMPANY_ADMIN', status: 'ACTIVE' });
      const { token } = await this.tokens.issue(tx, { purpose: 'ACCOUNT_ACTIVATION', email: admin.email, userId: admin.id });
      await this.email.enqueue(tx, {
        to: admin.email,
        userId: admin.id,
        category: 'SECURITY',
        template: 'account_activation',
        payload: { token, name: admin.name, companyName: company.name },
      });
      return { companyId: company.id, status: company.status, adminActivationSent: true };
    });
  }

  async assertPortalHr(tx: Tx, userId: string): Promise<void> {
    const [hr] = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, userId), eq(users.role, 'PORTAL_HR'), eq(users.status, 'ACTIVE')))
      .limit(1);
    if (!hr) throw AppError.validation([{ field: 'portalHrUserId', code: 'NOT_ACTIVE_PORTAL_HR', message: 'Not an active HiLabs HR' }]);
  }

  // ───────────── HiLabs-side company management ─────────────

  async listCompanies(actor: Actor, q: { status?: CompanyStatus; query?: string; assignedPortalHrId?: string; limit: number; cursor?: string }) {
    const ks = new Keyset(companies.createdAt, companies.id, q.cursor);
    const rows = await this.dbs.read((db) =>
      db
        .select()
        .from(companies)
        .where(
          and(
            ks.where(),
            q.status ? eq(companies.status, q.status) : undefined,
            q.query ? ilike(companies.name, `%${q.query}%`) : undefined,
            actor.role === 'PORTAL_HR'
              ? eq(companies.assignedPortalHrId, actor.userId)
              : q.assignedPortalHrId
                ? eq(companies.assignedPortalHrId, q.assignedPortalHrId)
                : undefined,
          ),
        )
        .orderBy(...ks.orderBy())
        .limit(q.limit + 1),
    );
    return ks.page(rows, q.limit, (r) => ({ v: r.createdAt, id: r.id })).map(companyStaffView);
  }

  async getCompany(actor: Actor, companyId: string) {
    return this.dbs.read(async (db) => {
      const company = await this.access.forStaff(db, actor, companyId);
      const domains = await db.select().from(companyDomains).where(eq(companyDomains.companyId, companyId));
      const members = await db
        .select({ userId: users.id, name: users.name, email: users.email, role: companyMemberships.role, status: companyMemberships.status })
        .from(companyMemberships)
        .innerJoin(users, eq(users.id, companyMemberships.userId))
        .where(eq(companyMemberships.companyId, companyId));
      return {
        ...companyStaffView(company),
        domains: domains.map((d) => ({ domainId: d.id, domain: d.domain, verified: !!d.verifiedAt, verifiedAt: d.verifiedAt })),
        members,
      };
    });
  }

  async decide(
    actor: Actor,
    companyId: string,
    input: { decision: 'APPROVED' | 'REJECTED'; reason?: string; verificationChecklist: VerificationChecklist },
  ) {
    return this.dbs.tx(async (tx) => {
      const company = await this.access.forStaff(tx, actor, companyId, { forUpdate: true });
      if (company.status !== 'IN_REVIEW') throw new AppError('INVALID_TRANSITION', `Company is ${company.status}, not IN_REVIEW`);
      const status = input.decision === 'APPROVED' ? 'ACTIVE' : 'REJECTED';
      const now = new Date();
      await tx
        .update(companies)
        .set({
          status,
          verificationChecklist: input.verificationChecklist,
          decidedBy: actor.userId,
          decidedAt: now,
          decisionReason: input.reason ?? null,
          version: sql`${companies.version} + 1`,
        })
        .where(eq(companies.id, companyId));
      await this.notifyCompanyDecision(tx, company, status, input.reason);
      return { companyId, status, decidedAt: now, decidedBy: actor.userId };
    });
  }

  async setSuspended(actor: Actor, companyId: string, suspend: boolean, reason: string) {
    return this.dbs.tx(async (tx) => {
      const company = await this.access.forStaff(tx, actor, companyId, { forUpdate: true });
      const from = suspend ? 'ACTIVE' : 'SUSPENDED';
      if (company.status !== from) throw new AppError('INVALID_TRANSITION', `Company is ${company.status}`);
      const status = suspend ? 'SUSPENDED' : 'ACTIVE';
      await tx
        .update(companies)
        .set({ status, statusReason: reason, version: sql`${companies.version} + 1` })
        .where(eq(companies.id, companyId));
      await audit(tx, actor, { action: suspend ? 'company_suspended' : 'company_reactivated', targetType: 'companies', targetId: companyId, companyId, reason });
      if (suspend) {
        // PRD §8.5: suspension signs every member out; jobs drop out of search because the company is not ACTIVE.
        const ids = await tx
          .select({ userId: companyMemberships.userId })
          .from(companyMemberships)
          .where(eq(companyMemberships.companyId, companyId));
        if (ids.length) {
          await tx
            .update(refreshSessions)
            .set({ revokedAt: new Date(), revokedReason: 'COMPANY_SUSPENDED' })
            .where(and(inArray(refreshSessions.userId, ids.map((i) => i.userId)), sql`${refreshSessions.revokedAt} is null`));
        }
      }
      await this.notifyCompanyDecision(tx, company, status, reason);
      return { companyId, status, reason };
    });
  }

  private async notifyCompanyDecision(tx: Tx, company: { id: string; name: string; assignedPortalHrId: string | null }, status: string, reason?: string) {
    const label = { ACTIVE: 'approved', REJECTED: 'rejected', SUSPENDED: 'suspended' }[status] ?? status.toLowerCase();
    const admins = await memberIds(tx, company.id, true);
    await this.notifications.notify(tx, {
      userIds: [...admins, ...(company.assignedPortalHrId ? [company.assignedPortalHrId] : [])],
      type: `COMPANY_${status}`,
      title: `${company.name} was ${label}`,
      body: reason ? `Reason: ${reason}` : `${company.name} is now ${status}.`,
      data: { companyId: company.id, status },
      link: `/company/${company.id}`,
    });
  }

  /** P1: HiLabs HR confirms a company domain after checking it. */
  async verifyDomain(actor: Actor, companyId: string, domainId: string) {
    return this.dbs.tx(async (tx) => {
      await this.access.forStaff(tx, actor, companyId);
      const [row] = await tx
        .update(companyDomains)
        .set({ verifiedAt: new Date(), verifiedBy: actor.userId })
        .where(and(eq(companyDomains.id, domainId), eq(companyDomains.companyId, companyId)))
        .returning();
      if (!row) throw new AppError('NOT_FOUND', 'Domain not found');
      return { domainId: row.id, domain: row.domain, verified: true, verifiedAt: row.verifiedAt };
    });
  }

  async updatePermissions(
    actor: Actor,
    companyId: string,
    expectedVersion: number,
    input: { contactRevealStage?: (typeof contactRevealStage.enumValues)[number]; talentScope?: Partial<TalentScope>; reason: string },
  ) {
    return this.dbs.tx(async (tx) => {
      const company = await this.access.forStaff(tx, actor, companyId, { forUpdate: true });
      if (company.version !== expectedVersion) throw new AppError('ETAG_MISMATCH');
      const talentScope: TalentScope | undefined = input.talentScope
        ? {
            batchYears: input.talentScope.batchYears ?? [],
            programIds: input.talentScope.programIds ?? [],
            cohorts: input.talentScope.cohorts ?? [],
            learnerTypes: input.talentScope.learnerTypes ?? [],
          }
        : undefined;
      const [row] = await tx
        .update(companies)
        .set({
          ...(input.contactRevealStage ? { contactRevealStage: input.contactRevealStage } : {}),
          ...(talentScope ? { talentScope } : {}),
          version: sql`${companies.version} + 1`,
        })
        .where(eq(companies.id, companyId))
        .returning();
      await audit(tx, actor, {
        action: 'company_permissions_changed',
        targetType: 'companies',
        targetId: companyId,
        companyId,
        reason: input.reason,
        before: { contactRevealStage: company.contactRevealStage, talentScope: company.talentScope },
        after: { contactRevealStage: row.contactRevealStage, talentScope: row.talentScope },
      });
      await this.notifications.notify(tx, {
        userIds: await memberIds(tx, companyId, true),
        type: 'COMPANY_PERMISSIONS_CHANGED',
        title: 'HiLabs updated your company settings',
        body: `Contact details now show from ${row.contactRevealStage}. Reason: ${input.reason}`,
        data: { companyId },
      });
      return { company: companyStaffView(row), version: row.version };
    });
  }

  /** Companies still assigned to a HiLabs HR (shown when deactivating them, PRD §3.5). */
  async countAssigned(userId: string): Promise<number> {
    const [row] = await this.dbs.read((db) =>
      db.select({ n: count() }).from(companies).where(eq(companies.assignedPortalHrId, userId)),
    );
    return row?.n ?? 0;
  }
}

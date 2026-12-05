import { Injectable } from '@nestjs/common';
import { and, desc, eq, gt, lte, sql } from 'drizzle-orm';
import type { Actor } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { CompanyAccessService } from '../../common/security/company-access.service';
import { PasswordService } from '../../common/security/password.service';
import { addDays, generateToken, sha256 } from '../../common/security/tokens';
import { DbService, Tx } from '../../db/db.service';
import {
  companies,
  companyDomains,
  companyMemberships,
  companyUserProfiles,
  hrInvitations,
  membershipRole,
  users,
} from '../../db/schema';
import { EmailService } from '../email/email.service';
import { FilesService } from '../files/files.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PlatformSettingsService } from '../settings/platform-settings.service';
import { companyView, emailDomain, insertDomains, memberIds, normalizeDomains } from './company-helpers';

type MembershipRole = (typeof membershipRole.enumValues)[number];
type HrInvitation = typeof hrInvitations.$inferSelect;

function hrInvitationView(i: HrInvitation) {
  return {
    invitationId: i.id,
    invitedEmail: i.email,
    membershipRole: i.membershipRole,
    preApproved: i.preApproved,
    status: i.status === 'PENDING' && i.expiresAt <= new Date() ? 'EXPIRED' : i.status,
    expiresAt: i.expiresAt,
    invitedBy: i.invitedBy,
    acceptedAt: i.acceptedAt,
    revokedAt: i.revokedAt,
    createdAt: i.createdAt,
  };
}

export interface CompanyPatch {
  name?: string;
  website?: string | null;
  location?: string | null;
  linkedinUrl?: string | null;
  gstin?: string | null;
  description?: string | null;
  industry?: string | null;
  sizeRange?: string | null;
  logoFileId?: string | null;
  restrictHrInvitesToDomains?: boolean;
}

@Injectable()
export class CompanyTeamService {
  constructor(
    private readonly dbs: DbService,
    private readonly access: CompanyAccessService,
    private readonly passwords: PasswordService,
    private readonly settings: PlatformSettingsService,
    private readonly email: EmailService,
    private readonly notifications: NotificationsService,
    private readonly files: FilesService,
  ) {}

  // ───────────── company profile ─────────────

  async getCompany(actor: Actor, companyId: string) {
    const { company, membership } = await this.dbs.read((db) => this.access.resolve(db, actor, companyId, { staffRead: true }));
    const domains = await this.listDomainsRaw(companyId);
    return {
      company: { ...companyView(company), myRole: membership?.role ?? null, domains },
      version: company.version,
    };
  }

  async updateCompany(actor: Actor, companyId: string, expectedVersion: number, patch: CompanyPatch) {
    return this.dbs.tx(async (tx) => {
      await this.access.resolve(tx, actor, companyId, { admin: true });
      if (patch.logoFileId) {
        const file = await this.files.find(tx, patch.logoFileId);
        if (!file || file.purpose !== 'COMPANY_LOGO') throw new AppError('FILE_PURPOSE_MISMATCH', 'logoFileId must be a COMPANY_LOGO file');
        if (file.ownerUserId !== actor.userId) throw new AppError('NOT_FOUND', 'File not found');
        if (file.status !== 'READY') throw new AppError(file.status === 'REJECTED' ? 'FILE_REJECTED' : 'FILE_SCAN_PENDING');
      }
      const [row] = await tx
        .update(companies)
        .set({ ...patch, version: sql`${companies.version} + 1` })
        .where(and(eq(companies.id, companyId), eq(companies.version, expectedVersion)))
        .returning();
      if (!row) throw new AppError('ETAG_MISMATCH');
      return { company: companyView(row), version: row.version };
    });
  }

  // ───────────── members ─────────────

  async listMembers(actor: Actor, companyId: string) {
    return this.dbs.read(async (db) => {
      await this.access.resolve(db, actor, companyId, { staffRead: true });
      const rows = await db
        .select({ m: companyMemberships, u: users, p: companyUserProfiles })
        .from(companyMemberships)
        .innerJoin(users, eq(users.id, companyMemberships.userId))
        .leftJoin(companyUserProfiles, eq(companyUserProfiles.userId, users.id))
        .where(and(eq(companyMemberships.companyId, companyId), sql`${companyMemberships.status} in ('ACTIVE', 'DEACTIVATED')`))
        .orderBy(desc(companyMemberships.createdAt));
      const verified = new Set(
        (await db.select().from(companyDomains).where(eq(companyDomains.companyId, companyId)))
          .filter((d) => d.verifiedAt)
          .map((d) => d.domain),
      );
      return rows.map(({ m, u, p }) => ({
        userId: u.id,
        name: u.name,
        email: u.email,
        emailDomainStatus: verified.has(emailDomain(u.email)) ? 'COMPANY_DOMAIN' : 'PERSONAL_EMAIL',
        role: m.role,
        status: m.status,
        designation: p?.designation ?? null,
        joinedAt: m.createdAt,
      }));
    });
  }

  async deactivateMember(actor: Actor, companyId: string, userId: string) {
    return this.dbs.tx(async (tx) => {
      await this.access.resolve(tx, actor, companyId, { admin: true });
      const [row] = await tx
        .update(companyMemberships)
        .set({ status: 'DEACTIVATED', decidedBy: actor.userId, decidedAt: new Date() })
        .where(
          and(eq(companyMemberships.companyId, companyId), eq(companyMemberships.userId, userId), eq(companyMemberships.status, 'ACTIVE')),
        )
        .returning();
      if (!row) throw new AppError('NOT_FOUND', 'Active member not found');
      return { userId, role: row.role, status: row.status };
    });
  }

  /** P1: promote to admin or demote to HR. The last active admin cannot be demoted (DB trigger). */
  async changeMemberRole(actor: Actor, companyId: string, userId: string, role: MembershipRole) {
    return this.dbs.tx(async (tx) => {
      await this.access.resolve(tx, actor, companyId, { admin: true });
      const [row] = await tx
        .update(companyMemberships)
        .set({ role })
        .where(
          and(eq(companyMemberships.companyId, companyId), eq(companyMemberships.userId, userId), eq(companyMemberships.status, 'ACTIVE')),
        )
        .returning();
      if (!row) throw new AppError('NOT_FOUND', 'Active member not found');
      return { userId, role: row.role, status: row.status };
    });
  }

  // ───────────── HR invitations (PRD §3.3, §8.6) ─────────────

  async inviteHr(actor: Actor, companyId: string, input: { email: string; membershipRole: MembershipRole; preApproved: boolean }) {
    const ttl = (await this.settings.get()).hrInvitationTtlDays;
    const token = generateToken();
    return this.dbs.tx(async (tx) => {
      const { company } = await this.access.resolve(tx, actor, companyId, { admin: true, activeCompany: true });
      if (company.restrictHrInvitesToDomains) {
        const domains = await tx.select({ domain: companyDomains.domain }).from(companyDomains).where(eq(companyDomains.companyId, companyId));
        if (!domains.some((d) => d.domain === emailDomain(input.email))) {
          throw new AppError('EMAIL_DOMAIN_NOT_ALLOWED', 'This company only invites emails on its own domains');
        }
      }
      const [existing] = await tx
        .select({ status: companyMemberships.status })
        .from(companyMemberships)
        .innerJoin(users, eq(users.id, companyMemberships.userId))
        .where(and(eq(companyMemberships.companyId, companyId), eq(users.email, input.email)))
        .limit(1);
      if (existing && (existing.status === 'ACTIVE' || existing.status === 'PENDING')) throw new AppError('ALREADY_A_MEMBER');
      const [otherRole] = await tx.select({ role: users.role }).from(users).where(eq(users.email, input.email)).limit(1);
      if (otherRole && otherRole.role !== 'COMPANY_USER') {
        throw new AppError('CONFLICT', 'This email belongs to a student or HiLabs account');
      }
      // An expired invite should not block a new one (the unique index covers PENDING rows).
      await tx
        .update(hrInvitations)
        .set({ status: 'REVOKED', revokedAt: new Date() })
        .where(and(eq(hrInvitations.companyId, companyId), eq(hrInvitations.email, input.email), eq(hrInvitations.status, 'PENDING'), lte(hrInvitations.expiresAt, new Date())));

      const [inv] = await tx
        .insert(hrInvitations)
        .values({
          companyId,
          email: input.email,
          membershipRole: input.membershipRole,
          preApproved: input.preApproved,
          tokenHash: sha256(token),
          expiresAt: addDays(new Date(), ttl),
          invitedBy: actor.userId,
        })
        .returning();
      await this.sendHrInvitation(tx, inv, token, company.name, actor);
      return hrInvitationView(inv);
    });
  }

  private async sendHrInvitation(tx: Tx, inv: HrInvitation, token: string, companyName: string, actor: Actor) {
    const [inviter] = await tx.select({ name: users.name }).from(users).where(eq(users.id, actor.userId)).limit(1);
    await this.email.enqueue(tx, {
      to: inv.email,
      category: 'SECURITY',
      template: 'hr_invitation',
      payload: { token, companyName, inviterName: inviter?.name, expiresAt: inv.expiresAt.toISOString().slice(0, 10) },
    });
  }

  async listHrInvitations(actor: Actor, companyId: string) {
    return this.dbs.read(async (db) => {
      await this.access.resolve(db, actor, companyId, { admin: true });
      const rows = await db.select().from(hrInvitations).where(eq(hrInvitations.companyId, companyId)).orderBy(desc(hrInvitations.createdAt));
      return rows.map(hrInvitationView);
    });
  }

  private async pendingInvitation(tx: Tx, companyId: string, invitationId: string): Promise<HrInvitation> {
    const [inv] = await tx
      .select()
      .from(hrInvitations)
      .where(and(eq(hrInvitations.id, invitationId), eq(hrInvitations.companyId, companyId)))
      .for('update')
      .limit(1);
    if (!inv) throw new AppError('NOT_FOUND', 'Invitation not found');
    if (inv.status !== 'PENDING') throw new AppError('INVALID_TRANSITION', `Invitation is ${inv.status}`);
    return inv;
  }

  async revokeHrInvitation(actor: Actor, companyId: string, invitationId: string) {
    return this.dbs.tx(async (tx) => {
      await this.access.resolve(tx, actor, companyId, { admin: true });
      await this.pendingInvitation(tx, companyId, invitationId);
      const [row] = await tx
        .update(hrInvitations)
        .set({ status: 'REVOKED', revokedAt: new Date() })
        .where(eq(hrInvitations.id, invitationId))
        .returning();
      return hrInvitationView(row);
    });
  }

  /** P1: new token and expiry; the old link dies. */
  async resendHrInvitation(actor: Actor, companyId: string, invitationId: string) {
    const ttl = (await this.settings.get()).hrInvitationTtlDays;
    const token = generateToken();
    return this.dbs.tx(async (tx) => {
      const { company } = await this.access.resolve(tx, actor, companyId, { admin: true, activeCompany: true });
      await this.pendingInvitation(tx, companyId, invitationId);
      const [row] = await tx
        .update(hrInvitations)
        .set({ tokenHash: sha256(token), expiresAt: addDays(new Date(), ttl) })
        .where(eq(hrInvitations.id, invitationId))
        .returning();
      await this.sendHrInvitation(tx, row, token, company.name, actor);
      return hrInvitationView(row);
    });
  }

  private async liveHrInvitation(q: Tx | DbService['db'], token: string, lock = false) {
    const query = q
      .select({ inv: hrInvitations, companyName: companies.name, companyStatus: companies.status })
      .from(hrInvitations)
      .innerJoin(companies, eq(companies.id, hrInvitations.companyId))
      .where(and(eq(hrInvitations.tokenHash, sha256(token)), eq(hrInvitations.status, 'PENDING'), gt(hrInvitations.expiresAt, new Date())))
      .limit(1);
    const [row] = lock ? await query.for('update', { of: hrInvitations }) : await query;
    if (!row) throw new AppError('LINK_EXPIRED');
    return row;
  }

  async describeHrInvitation(token: string) {
    const { inv, companyName } = await this.liveHrInvitation(this.dbs.db, token);
    const [user] = await this.dbs.read((db) => db.select({ id: users.id }).from(users).where(eq(users.email, inv.email)).limit(1));
    return { companyId: inv.companyId, companyName, email: inv.email, membershipRole: inv.membershipRole, expiresAt: inv.expiresAt, existingAccount: !!user };
  }

  async acceptHrInvitation(token: string, input: { name?: string; password: string; designation?: string; phone?: string }) {
    const { inv: peek } = await this.liveHrInvitation(this.dbs.db, token);
    const [existingUser] = await this.dbs.read((db) => db.select().from(users).where(eq(users.email, peek.email)).limit(1));
    let passwordHash: string | undefined;
    if (existingUser) {
      if (existingUser.role !== 'COMPANY_USER') throw new AppError('CONFLICT', 'This email belongs to a student or HiLabs account');
      if (!existingUser.passwordHash || !(await this.passwords.verify(existingUser.passwordHash, input.password))) {
        throw new AppError('INVALID_CREDENTIALS', 'Use the password of your existing account');
      }
    } else {
      if (!input.name) throw AppError.validation([{ field: 'name', code: 'REQUIRED', message: 'Name is required for a new account' }]);
      await this.passwords.assertAcceptable(input.password);
      passwordHash = await this.passwords.hash(input.password);
    }

    return this.dbs.tx(async (tx) => {
      const { inv, companyName } = await this.liveHrInvitation(tx, token, true);
      const now = new Date();
      const userId =
        existingUser?.id ??
        (
          await tx
            .insert(users)
            .values({
              email: inv.email,
              passwordHash,
              role: 'COMPANY_USER',
              status: 'ACTIVE',
              name: input.name!,
              emailVerifiedAt: now,
              passwordChangedAt: now,
            })
            .returning({ id: users.id })
        )[0].id;
      if (existingUser && !existingUser.emailVerifiedAt) {
        await tx.update(users).set({ emailVerifiedAt: now }).where(eq(users.id, userId));
      }

      const status = inv.preApproved ? 'ACTIVE' : 'PENDING';
      const [prior] = await tx
        .select()
        .from(companyMemberships)
        .where(and(eq(companyMemberships.companyId, inv.companyId), eq(companyMemberships.userId, userId)))
        .limit(1);
      if (prior && (prior.status === 'ACTIVE' || prior.status === 'PENDING')) throw new AppError('ALREADY_A_MEMBER');
      const [membership] = prior
        ? await tx
            .update(companyMemberships)
            .set({ status, role: inv.membershipRole, invitationId: inv.id, decidedBy: null, decidedAt: null, decisionReason: null })
            .where(eq(companyMemberships.id, prior.id))
            .returning()
        : await tx
            .insert(companyMemberships)
            .values({ companyId: inv.companyId, userId, role: inv.membershipRole, status, invitationId: inv.id })
            .returning();

      const profileSet = {
        ...(input.designation !== undefined ? { designation: input.designation } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
      };
      const insertProfile = tx
        .insert(companyUserProfiles)
        .values({ userId, designation: input.designation ?? null, phone: input.phone ?? null });
      await (Object.keys(profileSet).length
        ? insertProfile.onConflictDoUpdate({ target: companyUserProfiles.userId, set: profileSet })
        : insertProfile.onConflictDoNothing());
      await tx.update(hrInvitations).set({ status: 'ACCEPTED', acceptedAt: now, acceptedUserId: userId }).where(eq(hrInvitations.id, inv.id));

      if (status === 'PENDING') {
        await this.notifications.notify(tx, {
          userIds: await memberIds(tx, inv.companyId, true),
          type: 'HR_AWAITING_APPROVAL',
          title: 'New HR waiting for approval',
          body: `${input.name ?? existingUser?.name ?? inv.email} accepted your invitation to ${companyName}.`,
          data: { companyId: inv.companyId, membershipRequestId: membership.id },
          link: `/company/${inv.companyId}/team`,
        });
      }
      return { membershipRequestId: membership.id, status: membership.status, emailVerified: true };
    });
  }

  // ───────────── membership requests ─────────────

  async listMembershipRequests(actor: Actor, companyId: string) {
    return this.dbs.read(async (db) => {
      await this.access.resolve(db, actor, companyId, { admin: true });
      const rows = await db
        .select({ m: companyMemberships, u: users, p: companyUserProfiles })
        .from(companyMemberships)
        .innerJoin(users, eq(users.id, companyMemberships.userId))
        .leftJoin(companyUserProfiles, eq(companyUserProfiles.userId, users.id))
        .where(and(eq(companyMemberships.companyId, companyId), eq(companyMemberships.status, 'PENDING')))
        .orderBy(desc(companyMemberships.createdAt));
      return rows.map(({ m, u, p }) => ({
        requestId: m.id,
        userId: u.id,
        name: u.name,
        email: u.email,
        membershipRole: m.role,
        designation: p?.designation ?? null,
        phone: p?.phone ?? null,
        requestedAt: m.updatedAt,
      }));
    });
  }

  async decideMembership(actor: Actor, companyId: string, requestId: string, input: { decision: 'APPROVED' | 'REJECTED'; reason?: string }) {
    return this.dbs.tx(async (tx) => {
      const { company } = await this.access.resolve(tx, actor, companyId, { admin: true });
      const status = input.decision === 'APPROVED' ? 'ACTIVE' : 'REJECTED';
      const [row] = await tx
        .update(companyMemberships)
        .set({ status, decidedBy: actor.userId, decidedAt: new Date(), decisionReason: input.reason ?? null })
        .where(and(eq(companyMemberships.id, requestId), eq(companyMemberships.companyId, companyId), eq(companyMemberships.status, 'PENDING')))
        .returning();
      if (!row) throw new AppError('NOT_FOUND', 'Pending membership request not found');
      await this.notifications.notify(tx, {
        userIds: [row.userId],
        type: `HR_MEMBERSHIP_${status}`,
        title: status === 'ACTIVE' ? `You can now recruit for ${company.name}` : `Your request to join ${company.name} was declined`,
        body: input.reason ?? (status === 'ACTIVE' ? 'Your company admin approved your account.' : 'Contact your company admin for details.'),
        data: { companyId },
        link: '/company',
      });
      return { requestId: row.id, userId: row.userId, status: row.status };
    });
  }

  // ───────────── domains (P1) ─────────────

  private async listDomainsRaw(companyId: string) {
    const rows = await this.dbs.read((db) => db.select().from(companyDomains).where(eq(companyDomains.companyId, companyId)));
    return rows.map((d) => ({ domainId: d.id, domain: d.domain, verified: !!d.verifiedAt, verifiedAt: d.verifiedAt }));
  }

  async listDomains(actor: Actor, companyId: string) {
    await this.dbs.read((db) => this.access.resolve(db, actor, companyId, { staffRead: true }));
    return this.listDomainsRaw(companyId);
  }

  async addDomain(actor: Actor, companyId: string, domain: string) {
    const [normalized] = normalizeDomains([domain], 'domain');
    await this.dbs.tx(async (tx) => {
      await this.access.resolve(tx, actor, companyId, { admin: true });
      await insertDomains(tx, companyId, [normalized]);
    });
    return (await this.listDomainsRaw(companyId)).find((d) => d.domain === normalized)!;
  }

  async removeDomain(actor: Actor, companyId: string, domainId: string): Promise<void> {
    await this.dbs.tx(async (tx) => {
      await this.access.resolve(tx, actor, companyId, { admin: true });
      const [row] = await tx
        .delete(companyDomains)
        .where(and(eq(companyDomains.id, domainId), eq(companyDomains.companyId, companyId)))
        .returning({ id: companyDomains.id });
      if (!row) throw new AppError('NOT_FOUND', 'Domain not found');
    });
  }

  // ───────────── recruiter profile ─────────────

  async getMyProfile(actor: Actor) {
    if (actor.role !== 'COMPANY_USER') throw new AppError('FORBIDDEN');
    const profile = await this.ensureProfile(actor.userId);
    const [user] = await this.dbs.read((db) => db.select().from(users).where(eq(users.id, actor.userId)).limit(1));
    return { profile: this.profileView(user, profile), version: profile.version };
  }

  async updateMyProfile(
    actor: Actor,
    expectedVersion: number,
    patch: { name?: string; designation?: string | null; phone?: string | null; linkedinUrl?: string | null; photoFileId?: string | null },
  ) {
    if (actor.role !== 'COMPANY_USER') throw new AppError('FORBIDDEN');
    await this.ensureProfile(actor.userId);
    return this.dbs.tx(async (tx) => {
      if (patch.photoFileId) await this.files.requireUsable(tx, actor.userId, patch.photoFileId, 'PROFILE_PHOTO');
      const { name, ...rest } = patch;
      const [profile] = await tx
        .update(companyUserProfiles)
        .set({ ...rest, version: sql`${companyUserProfiles.version} + 1` })
        .where(and(eq(companyUserProfiles.userId, actor.userId), eq(companyUserProfiles.version, expectedVersion)))
        .returning();
      if (!profile) throw new AppError('ETAG_MISMATCH');
      const [user] = name
        ? await tx.update(users).set({ name }).where(eq(users.id, actor.userId)).returning()
        : await tx.select().from(users).where(eq(users.id, actor.userId));
      return { profile: this.profileView(user, profile), version: profile.version };
    });
  }

  private async ensureProfile(userId: string) {
    await this.dbs.tx((tx) => tx.insert(companyUserProfiles).values({ userId }).onConflictDoNothing());
    const [profile] = await this.dbs.read((db) => db.select().from(companyUserProfiles).where(eq(companyUserProfiles.userId, userId)).limit(1));
    return profile;
  }

  private profileView(user: typeof users.$inferSelect, p: typeof companyUserProfiles.$inferSelect) {
    return {
      userId: user.id,
      name: user.name,
      email: user.email,
      designation: p.designation,
      phone: p.phone,
      linkedinUrl: p.linkedinUrl,
      photoFileId: p.photoFileId,
      updatedAt: p.updatedAt,
    };
  }
}

import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gte, inArray, lt, lte, or, sql } from 'drizzle-orm';
import type { Actor } from '../../common/context/request-context';
import { audit } from '../../common/audit/audit';
import { AppError } from '../../common/errors/app-error';
import { decodeCursor, encodeCursor } from '../../common/http/cursor';
import { Page } from '../../common/http/envelope.interceptor';
import { CompanyAccessService, isStaff } from '../../common/security/company-access.service';
import { DbService, Tx } from '../../db/db.service';
import {
  applications,
  applicationStageHistory,
  auditLogs,
  companies,
  companyMemberships,
  featureFlags,
  jobs,
  platformSettings,
  searchFilters,
  studentProfiles,
  supportMessages,
  users,
  type SearchFilterConfig,
} from '../../db/schema';
import { OneTimeTokenService } from '../auth/one-time-token.service';
import { SessionService } from '../auth/session.service';
import { memberIds } from '../companies/company-helpers';
import { EmailService } from '../email/email.service';
import { NotificationsService } from '../notifications/notifications.service';
import { FeatureFlagsService } from '../settings/feature-flags.service';
import { PlatformSettingsService } from '../settings/platform-settings.service';

export type SettingsPatch = Partial<
  Pick<
    typeof platformSettings.$inferSelect,
    | 'hrInvitationTtlDays'
    | 'companyInvitationTtlDays'
    | 'applyCompletionThreshold'
    | 'talentSearchCompletionThreshold'
    | 'maxApplicationsPerStudentPerDay'
    | 'talentProfileViewsPerCompanyPerDay'
    | 'idleSessionTimeoutMinutes'
    | 'reapplyCooldownDays'
  >
>;

export interface OverrideInput {
  targetType: 'APPLICATION' | 'COMPANY' | 'MEMBERSHIP' | 'JOB';
  targetId: string;
  action: 'SET_STAGE' | 'SET_STATUS' | 'SET_ROLE';
  payload: Record<string, unknown>;
  reason: string;
}

const ALLOWED_OVERRIDES: Record<OverrideInput['targetType'], Partial<Record<OverrideInput['action'], readonly string[]>>> = {
  APPLICATION: { SET_STAGE: ['APPLIED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'OFFERED', 'HIRED', 'REJECTED', 'WITHDRAWN'] },
  COMPANY: { SET_STATUS: ['PENDING_ADMIN', 'IN_REVIEW', 'ACTIVE', 'REJECTED', 'SUSPENDED'] },
  MEMBERSHIP: { SET_STATUS: ['PENDING', 'ACTIVE', 'REJECTED', 'DEACTIVATED'], SET_ROLE: ['COMPANY_ADMIN', 'COMPANY_HR'] },
  JOB: { SET_STATUS: ['DRAFT', 'PUBLISHED', 'CLOSED'] },
};

const DEFAULT_FILTERS: SearchFilterConfig = { locations: [], featuredSkillIds: [], salaryBands: [] };

@Injectable()
export class AdminService {
  constructor(
    private readonly dbs: DbService,
    private readonly access: CompanyAccessService,
    private readonly settings: PlatformSettingsService,
    private readonly flags: FeatureFlagsService,
    private readonly tokens: OneTimeTokenService,
    private readonly sessions: SessionService,
    private readonly email: EmailService,
    private readonly notifications: NotificationsService,
  ) {}

  // ───────────── HiLabs staff (PRD §3.5, §8.13) ─────────────

  async createStaff(actor: Actor, input: { name: string; email: string; role: 'PORTAL_HR' | 'MASTER_ADMIN' }) {
    return this.dbs.tx(async (tx) => {
      const [taken] = await tx.select({ id: users.id }).from(users).where(eq(users.email, input.email)).limit(1);
      if (taken) throw new AppError('CONFLICT', 'An account with this email already exists');
      const [user] = await tx
        .insert(users)
        .values({ email: input.email, name: input.name, role: input.role, status: 'PENDING_ACTIVATION' })
        .returning();
      const { token } = await this.tokens.issue(tx, { purpose: 'ACCOUNT_ACTIVATION', email: user.email, userId: user.id });
      await this.email.enqueue(tx, {
        to: user.email,
        userId: user.id,
        category: 'SECURITY',
        template: 'account_activation',
        payload: { token, name: user.name },
      });
      await audit(tx, actor, { action: 'staff_created', targetType: 'users', targetId: user.id, after: { email: user.email, role: user.role } });
      return { userId: user.id, email: user.email, role: user.role, status: user.status };
    });
  }

  async listStaff() {
    const rows = await this.dbs.read((db) =>
      db
        .select({
          userId: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
          status: users.status,
          lastLoginAt: users.lastLoginAt,
          createdAt: users.createdAt,
          assignedCompanies: sql<number>`(select count(*)::int from ${companies} c where c.assigned_portal_hr_id = "users"."id")`,
        })
        .from(users)
        .where(inArray(users.role, ['PORTAL_HR', 'MASTER_ADMIN']))
        .orderBy(asc(users.name)),
    );
    return rows;
  }

  async setStaffActive(actor: Actor, userId: string, active: boolean) {
    if (userId === actor.userId) throw new AppError('FORBIDDEN', 'You cannot change your own account here');
    return this.dbs.tx(async (tx) => {
      const [staff] = await tx
        .select()
        .from(users)
        .where(and(eq(users.id, userId), inArray(users.role, ['PORTAL_HR', 'MASTER_ADMIN'])))
        .for('update')
        .limit(1);
      if (!staff) throw new AppError('NOT_FOUND', 'Staff member not found');
      if (active ? staff.status !== 'DEACTIVATED' : staff.status === 'DEACTIVATED') {
        throw new AppError('INVALID_TRANSITION', `Account is ${staff.status}`);
      }
      // A reactivated account that never set a password goes back to waiting for activation.
      const status = active ? (staff.passwordHash ? 'ACTIVE' : 'PENDING_ACTIVATION') : 'DEACTIVATED';
      await tx.update(users).set({ status, deactivatedAt: active ? null : new Date() }).where(eq(users.id, userId));
      if (!active) await this.sessions.revokeSessions(tx, userId, 'DEACTIVATED');
      // PRD §3.5: companies assigned to a deactivated HR must be reassigned; list them.
      const assigned = await tx
        .select({ companyId: companies.id, name: companies.name, status: companies.status })
        .from(companies)
        .where(eq(companies.assignedPortalHrId, userId));
      return { userId, status, companiesToReassign: active ? [] : assigned };
    });
  }

  async assignCompany(actor: Actor, companyId: string, input: { portalHrUserId: string; reason: string }) {
    return this.dbs.tx(async (tx) => {
      const company = await this.access.find(tx, companyId, true);
      const [hr] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, input.portalHrUserId), eq(users.role, 'PORTAL_HR'), eq(users.status, 'ACTIVE')))
        .limit(1);
      if (!hr) throw AppError.validation([{ field: 'portalHrUserId', code: 'NOT_ACTIVE_PORTAL_HR', message: 'Not an active HiLabs HR' }]);
      await tx.update(companies).set({ assignedPortalHrId: hr.id }).where(eq(companies.id, companyId));
      await audit(tx, actor, {
        action: 'company_assigned',
        targetType: 'companies',
        targetId: companyId,
        companyId,
        reason: input.reason,
        before: { assignedPortalHrId: company.assignedPortalHrId },
        after: { assignedPortalHrId: hr.id },
      });
      await this.notifications.notify(tx, {
        userIds: [hr.id],
        type: 'COMPANY_ASSIGNED',
        title: `${company.name} is now assigned to you`,
        body: input.reason,
        data: { companyId },
        link: `/admin/companies/${companyId}`,
      });
      return { companyId, assignedPortalHrId: hr.id };
    });
  }

  // ───────────── platform settings (PRD §10.1) ─────────────

  private settingsView(s: typeof platformSettings.$inferSelect) {
    const { id: _id, ...rest } = s;
    return rest;
  }

  async getSettings() {
    const [row] = await this.dbs.read((db) => db.select().from(platformSettings).where(eq(platformSettings.id, 1)));
    return { settings: this.settingsView(row), version: row.version };
  }

  async updateSettings(actor: Actor, expectedVersion: number, patch: SettingsPatch) {
    const out = await this.dbs.tx(async (tx) => {
      const [before] = await tx.select().from(platformSettings).where(eq(platformSettings.id, 1)).for('update');
      if (before.version !== expectedVersion) throw new AppError('ETAG_MISMATCH');
      const apply = patch.applyCompletionThreshold ?? before.applyCompletionThreshold;
      const talent = patch.talentSearchCompletionThreshold ?? before.talentSearchCompletionThreshold;
      if (talent < apply) {
        throw AppError.validation([
          { field: 'talentSearchCompletionThreshold', code: 'BELOW_APPLY_THRESHOLD', message: 'Cannot be below applyCompletionThreshold' },
        ]);
      }
      const [row] = await tx
        .update(platformSettings)
        .set({ ...patch, version: sql`${platformSettings.version} + 1`, updatedBy: actor.userId, updatedAt: new Date() })
        .where(eq(platformSettings.id, 1))
        .returning();
      return { settings: this.settingsView(row), version: row.version };
    });
    this.settings.invalidate();
    return out;
  }

  // ───────────── audit log (PRD §8.13) ─────────────

  async auditLogs(
    actor: Actor,
    q: { actorId?: string; targetType?: string; targetId?: string; action?: string; companyId?: string; from?: string; to?: string; limit: number; cursor?: string },
  ) {
    const after = decodeCursor<{ id: number }>(q.cursor);
    let companyScope = undefined;
    if (actor.role === 'PORTAL_HR') {
      // HiLabs HR only sees rows about their assigned companies.
      const mine = await this.dbs.read((db) => db.select({ id: companies.id }).from(companies).where(eq(companies.assignedPortalHrId, actor.userId)));
      if (!mine.length) return new Page([], null);
      companyScope = inArray(auditLogs.companyId, mine.map((m) => m.id));
    }
    const rows = await this.dbs.read((db) =>
      db
        .select({ log: auditLogs, actorName: users.name })
        .from(auditLogs)
        .leftJoin(users, eq(users.id, auditLogs.actorUserId))
        .where(
          and(
            companyScope,
            after ? lt(auditLogs.id, after.id) : undefined,
            q.actorId ? eq(auditLogs.actorUserId, q.actorId) : undefined,
            q.targetType ? eq(auditLogs.targetType, q.targetType) : undefined,
            q.targetId ? eq(auditLogs.targetId, q.targetId) : undefined,
            q.action ? eq(auditLogs.action, q.action) : undefined,
            q.companyId ? eq(auditLogs.companyId, q.companyId) : undefined,
            q.from ? gte(auditLogs.createdAt, new Date(q.from)) : undefined,
            q.to ? lte(auditLogs.createdAt, new Date(q.to)) : undefined,
          ),
        )
        .orderBy(desc(auditLogs.id))
        .limit(q.limit + 1),
    );
    const items = rows.slice(0, q.limit).map(({ log, actorName }) => ({ ...log, actorName }));
    const next = rows.length > q.limit ? encodeCursor({ id: items[items.length - 1].id }) : null;
    return new Page(items, next);
  }

  // ───────────── overrides (P1, PRD §2, §8.13) ─────────────

  async override(actor: Actor, input: OverrideInput) {
    const values = ALLOWED_OVERRIDES[input.targetType][input.action];
    if (!values) throw AppError.validation([{ field: 'action', code: 'NOT_ALLOWED', message: `${input.action} is not valid for ${input.targetType}` }]);
    const field = input.action === 'SET_STAGE' ? 'stage' : input.action === 'SET_ROLE' ? 'role' : 'status';
    const value = String(input.payload[field] ?? '');
    if (!values.includes(value)) {
      throw AppError.validation([{ field: `payload.${field}`, code: 'INVALID_VALUE', message: `One of ${values.join(', ')}` }]);
    }
    // Moving a final application is HiLabs Admin only (PRD §5.1).
    if (input.targetType === 'APPLICATION' && actor.role !== 'MASTER_ADMIN') throw new AppError('FORBIDDEN', 'Application overrides are HiLabs Admin only');

    return this.dbs.tx(
      async (tx) => {
        const { companyId, before, after } = await this.applyOverride(tx, actor, input, field, value);
        await audit(tx, actor, {
          action: `override_${input.targetType.toLowerCase()}_${input.action.toLowerCase()}`,
          targetType: input.targetType.toLowerCase(),
          targetId: input.targetId,
          companyId,
          reason: input.reason,
          before,
          after,
        });
        const company = await this.access.find(tx, companyId);
        await this.notifications.notify(tx, {
          userIds: [...(await memberIds(tx, companyId)), ...(company.assignedPortalHrId ? [company.assignedPortalHrId] : [])],
          type: 'OVERRIDE_APPLIED',
          title: 'HiLabs applied an override',
          body: `${input.targetType.toLowerCase()} ${field} set to ${value}. Reason: ${input.reason}`,
          data: { targetType: input.targetType, targetId: input.targetId, companyId },
        });
        return { targetType: input.targetType, targetId: input.targetId, before, after, reason: input.reason };
      },
      { override: true },
    );
  }

  private async applyOverride(tx: Tx, actor: Actor, input: OverrideInput, field: string, value: string) {
    switch (input.targetType) {
      case 'APPLICATION': {
        const [app] = await tx.select().from(applications).where(eq(applications.id, input.targetId)).for('update').limit(1);
        if (!app) throw new AppError('APPLICATION_NOT_FOUND');
        const stage = value as typeof app.stage;
        await tx.update(applications).set({ stage, closedAt: ['HIRED', 'REJECTED', 'WITHDRAWN'].includes(stage) ? new Date() : null, version: sql`${applications.version} + 1` }).where(eq(applications.id, app.id));
        await tx.insert(applicationStageHistory).values({ applicationId: app.id, fromStage: app.stage, toStage: stage, actorUserId: actor.userId, reasonCode: 'HILABS_OVERRIDE' });
        return { companyId: app.companyId, before: { stage: app.stage }, after: { stage } };
      }
      case 'COMPANY': {
        const company = await this.access.forStaff(tx, actor, input.targetId, { forUpdate: true });
        await tx.update(companies).set({ status: value as typeof company.status, statusReason: input.reason, version: sql`${companies.version} + 1` }).where(eq(companies.id, company.id));
        return { companyId: company.id, before: { status: company.status }, after: { status: value } };
      }
      case 'MEMBERSHIP': {
        const [m] = await tx.select().from(companyMemberships).where(eq(companyMemberships.id, input.targetId)).for('update').limit(1);
        if (!m) throw new AppError('NOT_FOUND', 'Membership not found');
        await this.access.forStaff(tx, actor, m.companyId);
        await tx.update(companyMemberships).set({ [field]: value }).where(eq(companyMemberships.id, m.id));
        return { companyId: m.companyId, before: { [field]: m[field as 'role' | 'status'] }, after: { [field]: value } };
      }
      case 'JOB': {
        const [job] = await tx.select().from(jobs).where(eq(jobs.id, input.targetId)).for('update').limit(1);
        if (!job) throw new AppError('JOB_NOT_FOUND');
        await this.access.forStaff(tx, actor, job.companyId);
        await tx.update(jobs).set({ status: value as typeof job.status, version: sql`${jobs.version} + 1` }).where(eq(jobs.id, job.id));
        return { companyId: job.companyId, before: { status: job.status }, after: { status: value } };
      }
    }
  }

  // ───────────── feature flags ─────────────

  listFlags() {
    return this.dbs.read((db) => db.select().from(featureFlags).orderBy(asc(featureFlags.key)));
  }

  async setFlag(actor: Actor, key: string, input: { enabled: boolean; description?: string }) {
    const [row] = await this.dbs.tx((tx) =>
      tx
        .update(featureFlags)
        .set({ enabled: input.enabled, ...(input.description !== undefined ? { description: input.description } : {}), updatedBy: actor.userId, updatedAt: new Date() })
        .where(eq(featureFlags.key, key))
        .returning(),
    );
    if (!row) throw new AppError('NOT_FOUND', 'Feature flag not found');
    await this.dbs.tx((tx) => audit(tx, actor, { action: 'feature_flag_changed', targetType: 'feature_flags', targetId: key, after: { enabled: row.enabled } }));
    this.flags.invalidate();
    return row;
  }

  // ───────────── metrics (P2) ─────────────

  async metrics() {
    return this.dbs.read(async (db) => {
      const group = async (table: string, col: string) => {
        const rows = await db.execute<{ k: string; n: number }>(sql.raw(`select ${col}::text as k, count(*)::int as n from ${table} group by 1`));
        return Object.fromEntries((rows as unknown as Array<{ k: string; n: number }>).map((r) => [r.k, r.n]));
      };
      const [studentsRow] = await db
        .select({
          total: sql<number>`count(*)::int`,
          discoverable: sql<number>`count(*) filter (where ${studentProfiles.discoverable})::int`,
        })
        .from(studentProfiles);
      const [recent] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(applications)
        .where(gte(applications.appliedAt, new Date(Date.now() - 30 * 86_400_000)));
      return {
        students: { ...studentsRow, byStatus: await group("(select status from users where role = 'STUDENT') s", 'status') },
        allowlist: await group('student_allowlist_entries', 'status'),
        companies: await group('companies', 'status'),
        jobs: await group('jobs', 'status'),
        applications: { byStage: await group('applications', 'stage'), last30Days: recent?.n ?? 0 },
        generatedAt: new Date(),
      };
    });
  }

  // ───────────── search filters (P2) ─────────────

  async getSearchFilters() {
    const [row] = await this.dbs.read((db) => db.select().from(searchFilters).where(eq(searchFilters.key, 'default')).limit(1));
    return row?.config ?? DEFAULT_FILTERS;
  }

  async putSearchFilters(actor: Actor, config: SearchFilterConfig) {
    await this.dbs.tx((tx) =>
      tx
        .insert(searchFilters)
        .values({ key: 'default', config, updatedBy: actor.userId })
        .onConflictDoUpdate({ target: searchFilters.key, set: { config, updatedBy: actor.userId } }),
    );
    return config;
  }

  // ───────────── support messages (P2) ─────────────

  private async supportAccess(actor: Actor, companyId: string) {
    await this.flags.require('support_messages');
    if (isStaff(actor)) return this.dbs.read((db) => this.access.forStaff(db, actor, companyId));
    const { company } = await this.dbs.read((db) => this.access.resolve(db, actor, companyId, { admin: true }));
    return company;
  }

  async listSupport(actor: Actor, companyId: string, q: { limit: number; cursor?: string }) {
    await this.supportAccess(actor, companyId);
    const after = decodeCursor<{ at: string; id: string }>(q.cursor);
    const rows = await this.dbs.read((db) =>
      db
        .select({ m: supportMessages, author: users.name })
        .from(supportMessages)
        .innerJoin(users, eq(users.id, supportMessages.authorUserId))
        .where(
          and(
            eq(supportMessages.companyId, companyId),
            after
              ? or(lt(supportMessages.createdAt, new Date(after.at)), and(eq(supportMessages.createdAt, new Date(after.at)), lt(supportMessages.id, after.id)))
              : undefined,
          ),
        )
        .orderBy(desc(supportMessages.createdAt), desc(supportMessages.id))
        .limit(q.limit + 1),
    );
    const items = rows.slice(0, q.limit).map(({ m, author }) => ({ id: m.id, body: m.body, fromHilabs: m.fromHilabs, authorName: author, createdAt: m.createdAt }));
    const last = rows.length > q.limit ? rows[q.limit - 1].m : null;
    return new Page(items, last ? encodeCursor({ at: last.createdAt.toISOString(), id: last.id }) : null);
  }

  async postSupport(actor: Actor, companyId: string, body: string) {
    const company = await this.supportAccess(actor, companyId);
    return this.dbs.tx(async (tx) => {
      const fromHilabs = isStaff(actor);
      const [m] = await tx.insert(supportMessages).values({ companyId, authorUserId: actor.userId, fromHilabs, body }).returning();
      const recipients = fromHilabs ? await memberIds(tx, companyId, true) : company.assignedPortalHrId ? [company.assignedPortalHrId] : [];
      await this.notifications.notify(tx, {
        userIds: recipients,
        type: 'SUPPORT_MESSAGE',
        title: fromHilabs ? 'New message from HiLabs' : `New message from ${company.name}`,
        body: body.slice(0, 200),
        data: { companyId, messageId: m.id },
        link: fromHilabs ? `/company/${companyId}/support` : `/admin/companies/${companyId}/support`,
      });
      return { id: m.id, body: m.body, fromHilabs, createdAt: m.createdAt };
    });
  }
}

import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import type { Actor } from '../../common/context/request-context';
import { zPageQuery } from '../../common/http/cursor';
import { IfMatch, parseIfMatch, setEtag } from '../../common/http/etag';
import { Idempotent } from '../../common/http/idempotency.interceptor';
import { ApiIfMatch, ApiZodBody, ApiZodQuery } from '../../common/http/openapi';
import { CurrentActor, Roles } from '../../common/security/decorators';
import { UuidPipe, zEmail, ZodPipe } from '../../common/validation/zod.pipe';
import { AdminService } from './admin.service';

const SETTINGS_TAG = 'platform-settings';

const StaffBody = z.strictObject({
  name: z.string().trim().min(1).max(100),
  email: zEmail,
  role: z.enum(['PORTAL_HR', 'MASTER_ADMIN']).default('PORTAL_HR'),
});
const AssignmentBody = z.strictObject({ portalHrUserId: z.uuid(), reason: z.string().trim().min(5).max(1000) });
const SettingsPatch = z.strictObject({
  hrInvitationTtlDays: z.number().int().min(1).max(30).optional(),
  companyInvitationTtlDays: z.number().int().min(1).max(60).optional(),
  applyCompletionThreshold: z.number().int().min(0).max(100).optional(),
  talentSearchCompletionThreshold: z.number().int().min(0).max(100).optional(),
  maxApplicationsPerStudentPerDay: z.number().int().min(1).max(200).optional(),
  talentProfileViewsPerCompanyPerDay: z.number().int().min(10).max(5000).optional(),
  idleSessionTimeoutMinutes: z.number().int().min(15).max(120).optional(),
  reapplyCooldownDays: z.number().int().min(0).max(365).optional(),
});
const AuditQuery = z.object({
  ...zPageQuery,
  actorId: z.uuid().optional(),
  targetType: z.string().max(60).optional(),
  targetId: z.string().max(100).optional(),
  action: z.string().max(100).optional(),
  companyId: z.uuid().optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
});
const OverrideBody = z.strictObject({
  targetType: z.enum(['APPLICATION', 'COMPANY', 'MEMBERSHIP', 'JOB']),
  targetId: z.uuid(),
  action: z.enum(['SET_STAGE', 'SET_STATUS', 'SET_ROLE']),
  payload: z.record(z.string(), z.unknown()),
  reason: z.string().trim().min(20).max(2000),
});
const FlagBody = z.strictObject({ enabled: z.boolean(), description: z.string().trim().max(300).optional() });
const SearchFiltersBody = z.strictObject({
  locations: z.array(z.string().trim().min(1).max(100)).max(200),
  featuredSkillIds: z.array(z.uuid()).max(100),
  salaryBands: z
    .array(z.strictObject({ label: z.string().trim().min(1).max(60), min: z.number().int().min(0).nullable(), max: z.number().int().min(0).nullable() }))
    .max(20),
});
const SupportBody = z.strictObject({ body: z.string().trim().min(1).max(5000) });

/** PRD §7.10: HiLabs Admin and operations. */
@ApiTags('Admin: operations')
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @ApiOperation({ summary: 'Create a HiLabs staff account', description: 'PENDING_ACTIVATION; they get an activation link.' })
  @ApiZodBody(StaffBody)
  @Roles('MASTER_ADMIN')
  @Idempotent()
  @Post('staff')
  @HttpCode(201)
  createStaff(@CurrentActor() actor: Actor, @Body(new ZodPipe(StaffBody)) body: z.output<typeof StaffBody>) {
    return this.admin.createStaff(actor, body);
  }

  @ApiOperation({ summary: 'HiLabs staff' })
  @Roles('MASTER_ADMIN')
  @Get('staff')
  staff() {
    return this.admin.listStaff();
  }

  @ApiOperation({ summary: 'Deactivate a staff account', description: 'Revokes their sessions and lists companies to reassign.' })
  @Roles('MASTER_ADMIN')
  @Post('staff/:userId/deactivation')
  @HttpCode(200)
  deactivate(@CurrentActor() actor: Actor, @Param('userId', UuidPipe) userId: string) {
    return this.admin.setStaffActive(actor, userId, false);
  }

  @ApiOperation({ summary: 'Reactivate a staff account' })
  @Roles('MASTER_ADMIN')
  @Post('staff/:userId/reactivation')
  @HttpCode(200)
  reactivate(@CurrentActor() actor: Actor, @Param('userId', UuidPipe) userId: string) {
    return this.admin.setStaffActive(actor, userId, true);
  }

  @ApiOperation({ summary: 'Assign a company to a HiLabs HR' })
  @ApiZodBody(AssignmentBody)
  @Roles('MASTER_ADMIN')
  @Put('companies/:companyId/assignment')
  assign(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) companyId: string, @Body(new ZodPipe(AssignmentBody)) body: z.output<typeof AssignmentBody>) {
    return this.admin.assignCompany(actor, companyId, body);
  }

  @ApiOperation({ summary: 'Platform settings', description: 'HiLabs HR read-only. ETag.' })
  @Roles('MASTER_ADMIN', 'PORTAL_HR')
  @Get('platform-settings')
  async settings(@Res({ passthrough: true }) res: Response) {
    const { settings, version } = await this.admin.getSettings();
    setEtag(res, SETTINGS_TAG, version);
    return settings;
  }

  @ApiOperation({ summary: 'Change platform settings', description: 'Needs If-Match. Every change is audited.' })
  @ApiZodBody(SettingsPatch)
  @ApiIfMatch()
  @Roles('MASTER_ADMIN')
  @Patch('platform-settings')
  async updateSettings(
    @CurrentActor() actor: Actor,
    @IfMatch() ifMatch: string | undefined,
    @Body(new ZodPipe(SettingsPatch)) body: z.output<typeof SettingsPatch>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { settings, version } = await this.admin.updateSettings(actor, parseIfMatch(ifMatch, SETTINGS_TAG), body);
    setEtag(res, SETTINGS_TAG, version);
    return settings;
  }

  @ApiOperation({ summary: 'Audit log', description: 'HiLabs HR sees rows about their assigned companies only.' })
  @ApiZodQuery(AuditQuery)
  @Roles('MASTER_ADMIN', 'PORTAL_HR')
  @Get('audit-logs')
  auditLogs(@CurrentActor() actor: Actor, @Query(new ZodPipe(AuditQuery)) q: z.output<typeof AuditQuery>) {
    return this.admin.auditLogs(actor, q);
  }

  @ApiOperation({
    summary: 'Override (P1)',
    description: 'Bypasses state machines with a written reason (20+ characters); audited and the company is notified. Application overrides are HiLabs Admin only.',
  })
  @ApiZodBody(OverrideBody)
  @Roles('MASTER_ADMIN', 'PORTAL_HR')
  @Idempotent()
  @Post('overrides')
  @HttpCode(201)
  override(@CurrentActor() actor: Actor, @Body(new ZodPipe(OverrideBody)) body: z.output<typeof OverrideBody>) {
    return this.admin.override(actor, body);
  }

  @ApiOperation({ summary: 'Feature flags' })
  @Roles('MASTER_ADMIN')
  @Get('feature-flags')
  flags() {
    return this.admin.listFlags();
  }

  @ApiOperation({ summary: 'Switch a feature flag' })
  @ApiZodBody(FlagBody)
  @Roles('MASTER_ADMIN')
  @Patch('feature-flags/:flagKey')
  setFlag(@CurrentActor() actor: Actor, @Param('flagKey') key: string, @Body(new ZodPipe(FlagBody)) body: z.output<typeof FlagBody>) {
    return this.admin.setFlag(actor, key, body);
  }

  @ApiOperation({ summary: 'Dashboard counts (P2)' })
  @Roles('MASTER_ADMIN', 'PORTAL_HR')
  @Get('metrics')
  metrics() {
    return this.admin.metrics();
  }

  @ApiOperation({ summary: 'Search filter options (P2)' })
  @Roles('MASTER_ADMIN')
  @Get('search-filters')
  searchFilters() {
    return this.admin.getSearchFilters();
  }

  @ApiOperation({ summary: 'Replace search filter options (P2)' })
  @ApiZodBody(SearchFiltersBody)
  @Roles('MASTER_ADMIN')
  @Put('search-filters')
  putSearchFilters(@CurrentActor() actor: Actor, @Body(new ZodPipe(SearchFiltersBody)) body: z.output<typeof SearchFiltersBody>) {
    return this.admin.putSearchFilters(actor, body);
  }
}

/** PRD §7.10 (P2): in-app messages between a company and its HiLabs HR. */
@ApiTags('Support messages')
@Controller('companies/:companyId/support-messages')
export class SupportMessagesController {
  constructor(private readonly admin: AdminService) {}

  @ApiOperation({ summary: 'Messages with HiLabs', description: 'Company Admins and the assigned HiLabs HR. Needs the support_messages flag.' })
  @ApiZodQuery(z.object({ ...zPageQuery }))
  @Get()
  list(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) companyId: string, @Query(new ZodPipe(z.object({ ...zPageQuery }))) q: { limit: number; cursor?: string }) {
    return this.admin.listSupport(actor, companyId, q);
  }

  @ApiOperation({ summary: 'Send a message' })
  @ApiZodBody(SupportBody)
  @Post()
  @HttpCode(201)
  send(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) companyId: string, @Body(new ZodPipe(SupportBody)) body: z.output<typeof SupportBody>) {
    return this.admin.postSupport(actor, companyId, body.body);
  }
}

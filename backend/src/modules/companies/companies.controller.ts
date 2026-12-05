import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import type { Actor } from '../../common/context/request-context';
import { zPageQuery } from '../../common/http/cursor';
import { IfMatch, parseIfMatch, setEtag } from '../../common/http/etag';
import { Idempotent } from '../../common/http/idempotency.interceptor';
import { ApiIfMatch, ApiZodBody, ApiZodQuery } from '../../common/http/openapi';
import { CurrentActor, Public, Roles } from '../../common/security/decorators';
import { UuidPipe, zEmail, zPassword, zToken, ZodPipe } from '../../common/validation/zod.pipe';
import { companyStatus, contactRevealStage, learnerType, membershipRole } from '../../db/schema';
import { CompanyOnboardingService } from './company-onboarding.service';
import { CompanyTeamService } from './company-team.service';

const zName = z.string().trim().min(1).max(200);
const zUrl = z.url().max(500);
const zText = (max: number) => z.string().trim().max(max);
const zGstin = z.string().trim().toUpperCase().regex(/^[0-9A-Z]{15}$/, 'GSTIN is 15 letters and digits');
const zChecklist = z.strictObject({ websiteChecked: z.boolean(), linkedinChecked: z.boolean(), gstinChecked: z.boolean() });
const zReason = z.string().trim().min(10).max(1000);
const zDecision = z.enum(['APPROVED', 'REJECTED']);

const InvitationBody = z.strictObject({
  proposedCompanyName: zName,
  contactEmail: zEmail,
  preApproved: z.boolean().default(false),
  note: zText(1000).optional(),
});
const InvitationListQuery = z.object({ ...zPageQuery, status: z.enum(['PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED']).optional() });
const RegistrationBody = z.strictObject({
  invitationToken: zToken,
  name: zName,
  website: zUrl,
  location: zText(200).min(1),
  linkedinUrl: zUrl.nullable().optional(),
  gstin: zGstin.nullable().optional(),
  emailDomains: z.array(z.string().max(253)).max(10).default([]),
  adminName: z.string().trim().min(1).max(100),
  adminEmail: zEmail,
  adminPassword: zPassword,
});
const CreateCompanyBody = z.strictObject({
  name: zName,
  website: zUrl.optional(),
  location: zText(200).optional(),
  linkedinUrl: zUrl.optional(),
  gstin: zGstin.optional(),
  emailDomains: z.array(z.string().max(253)).max(10).default([]),
  admin: z.strictObject({ name: z.string().trim().min(1).max(100), email: zEmail }),
  verificationChecklist: zChecklist,
  note: zText(1000).optional(),
  assignedPortalHrId: z.uuid().optional(),
});
const CompaniesQuery = z.object({
  ...zPageQuery,
  status: z.enum(companyStatus.enumValues).optional(),
  query: z.string().trim().max(100).optional(),
  assignedPortalHrId: z.uuid().optional(),
});
const DecisionBody = z
  .strictObject({ decision: zDecision, reason: zReason.optional(), verificationChecklist: zChecklist })
  .refine((b) => b.decision !== 'REJECTED' || !!b.reason, { path: ['reason'], message: 'A reason is required to reject' });
const ReasonBody = z.strictObject({ reason: zReason });
const PermissionsBody = z.strictObject({
  contactRevealStage: z.enum(contactRevealStage.enumValues).optional(),
  talentScope: z
    .strictObject({
      batchYears: z.array(z.number().int().min(1990).max(2100)).max(20).optional(),
      programIds: z.array(z.uuid()).max(50).optional(),
      cohorts: z.array(z.string().trim().min(1).max(60)).max(50).optional(),
      learnerTypes: z.array(z.enum(learnerType.enumValues)).max(2).optional(),
    })
    .optional(),
  reason: z.string().trim().min(10).max(1000),
});
const CompanyPatchBody = z.strictObject({
  name: zName.optional(),
  website: zUrl.nullable().optional(),
  location: zText(200).nullable().optional(),
  linkedinUrl: zUrl.nullable().optional(),
  gstin: zGstin.nullable().optional(),
  description: zText(5000).nullable().optional(),
  industry: zText(100).nullable().optional(),
  sizeRange: zText(40).nullable().optional(),
  logoFileId: z.uuid().nullable().optional(),
  restrictHrInvitesToDomains: z.boolean().optional(),
});
const RoleBody = z.strictObject({ role: z.enum(membershipRole.enumValues) });
const HrInviteBody = z.strictObject({
  email: zEmail,
  membershipRole: z.enum(membershipRole.enumValues).default('COMPANY_HR'),
  preApproved: z.boolean().default(false),
});
const zPhone = z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/, 'Not a phone number');
const AcceptBody = z.strictObject({
  name: z.string().trim().min(1).max(100).optional(),
  password: z.string().min(1).max(256),
  designation: zText(100).optional(),
  phone: zPhone.optional(),
});
const MembershipDecisionBody = z.strictObject({ decision: zDecision, reason: zText(1000).optional() });
const DomainBody = z.strictObject({ domain: z.string().trim().min(3).max(253) });
const MyProfileBody = z.strictObject({
  name: z.string().trim().min(1).max(100).optional(),
  designation: zText(100).nullable().optional(),
  phone: zPhone.nullable().optional(),
  linkedinUrl: zUrl.nullable().optional(),
  photoFileId: z.uuid().nullable().optional(),
});

/** PRD §7.3: company onboarding, HiLabs side. */
@ApiTags('Admin: companies')
@Roles('PORTAL_HR', 'MASTER_ADMIN')
@Controller('admin')
export class AdminCompaniesController {
  constructor(private readonly onboarding: CompanyOnboardingService) {}

  @ApiOperation({ summary: 'Invite a company (Route A)', description: 'The link is only emailed. Expiry from companyInvitationTtlDays.' })
  @ApiZodBody(InvitationBody)
  @Idempotent()
  @Post('company-registration-invitations')
  @HttpCode(201)
  invite(@CurrentActor() actor: Actor, @Body(new ZodPipe(InvitationBody)) body: z.output<typeof InvitationBody>) {
    return this.onboarding.createInvitation(actor, body);
  }

  @ApiOperation({ summary: 'List company invitations', description: 'HiLabs HR sees the ones they sent.' })
  @ApiZodQuery(InvitationListQuery)
  @Get('company-registration-invitations')
  listInvitations(@CurrentActor() actor: Actor, @Query(new ZodPipe(InvitationListQuery)) q: z.output<typeof InvitationListQuery>) {
    return this.onboarding.listInvitations(actor, q);
  }

  @ApiOperation({ summary: 'Revoke a company invitation' })
  @Post('company-registration-invitations/:invitationId/revocation')
  @HttpCode(200)
  revokeInvitation(@CurrentActor() actor: Actor, @Param('invitationId', UuidPipe) id: string) {
    return this.onboarding.revokeInvitation(actor, id);
  }

  @ApiOperation({ summary: 'Extend a company invitation', description: 'New expiry and a new emailed link.' })
  @Post('company-registration-invitations/:invitationId/extension')
  @HttpCode(200)
  extendInvitation(@CurrentActor() actor: Actor, @Param('invitationId', UuidPipe) id: string) {
    return this.onboarding.extendInvitation(actor, id);
  }

  @ApiOperation({ summary: 'Create a company (Route B)', description: 'Company is ACTIVE; the admin gets an activation link.' })
  @ApiZodBody(CreateCompanyBody)
  @Idempotent()
  @Post('companies')
  @HttpCode(201)
  create(@CurrentActor() actor: Actor, @Body(new ZodPipe(CreateCompanyBody)) body: z.output<typeof CreateCompanyBody>) {
    return this.onboarding.createCompany(actor, body);
  }

  @ApiOperation({ summary: 'List companies', description: 'HiLabs HR sees assigned companies.' })
  @ApiZodQuery(CompaniesQuery)
  @Get('companies')
  list(@CurrentActor() actor: Actor, @Query(new ZodPipe(CompaniesQuery)) q: z.output<typeof CompaniesQuery>) {
    return this.onboarding.listCompanies(actor, q);
  }

  @ApiOperation({ summary: 'Company detail for HiLabs', description: 'Includes checklist, domains and members. ETag for permissions.' })
  @Get('companies/:companyId')
  async get(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const company = await this.onboarding.getCompany(actor, id);
    setEtag(res, id, company.version);
    return company;
  }

  @ApiOperation({ summary: 'Approve or reject a company', description: 'Only from IN_REVIEW; otherwise 409 INVALID_TRANSITION.' })
  @ApiZodBody(DecisionBody)
  @Post('companies/:companyId/verification-decision')
  @HttpCode(200)
  decide(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) id: string, @Body(new ZodPipe(DecisionBody)) body: z.output<typeof DecisionBody>) {
    return this.onboarding.decide(actor, id, body);
  }

  @ApiOperation({ summary: 'Suspend a company', description: 'Signs out every member and hides its jobs.' })
  @ApiZodBody(ReasonBody)
  @Post('companies/:companyId/suspension')
  @HttpCode(200)
  suspend(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) id: string, @Body(new ZodPipe(ReasonBody)) body: z.output<typeof ReasonBody>) {
    return this.onboarding.setSuspended(actor, id, true, body.reason);
  }

  @ApiOperation({ summary: 'Reactivate a suspended company' })
  @ApiZodBody(ReasonBody)
  @Post('companies/:companyId/reactivation')
  @HttpCode(200)
  reactivate(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) id: string, @Body(new ZodPipe(ReasonBody)) body: z.output<typeof ReasonBody>) {
    return this.onboarding.setSuspended(actor, id, false, body.reason);
  }

  @ApiOperation({ summary: 'Mark a company domain verified' })
  @Post('companies/:companyId/domains/:domainId/verification')
  @HttpCode(200)
  verifyDomain(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) id: string, @Param('domainId', UuidPipe) domainId: string) {
    return this.onboarding.verifyDomain(actor, id, domainId);
  }

  @ApiOperation({ summary: 'Contact reveal stage and talent scope', description: 'Audited; company admins are notified.' })
  @ApiZodBody(PermissionsBody)
  @ApiIfMatch()
  @Patch('companies/:companyId/permissions')
  async permissions(
    @CurrentActor() actor: Actor,
    @Param('companyId', UuidPipe) id: string,
    @IfMatch() ifMatch: string | undefined,
    @Body(new ZodPipe(PermissionsBody)) body: z.output<typeof PermissionsBody>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.onboarding.updatePermissions(actor, id, parseIfMatch(ifMatch, id), body);
    setEtag(res, id, result.version);
    return result.company;
  }
}

/** PRD §7.3: the public half of Route A. */
@ApiTags('Company signup')
@Public()
@Controller()
export class CompanyRegistrationController {
  constructor(private readonly onboarding: CompanyOnboardingService) {}

  @ApiOperation({ summary: 'Describe a company invitation link' })
  @Get('company-registration-invitations/:token')
  describe(@Param('token', new ZodPipe(zToken)) token: string) {
    return this.onboarding.describeInvitation(token);
  }

  @ApiOperation({
    summary: 'Register a company from an invitation',
    description: 'Same email as invited → IN_REVIEW (or ACTIVE if pre-approved); a different email gets a verification link first.',
  })
  @ApiZodBody(RegistrationBody)
  @Idempotent()
  @Post('company-registrations')
  @HttpCode(201)
  register(@Body(new ZodPipe(RegistrationBody)) body: z.output<typeof RegistrationBody>) {
    return this.onboarding.register(body);
  }
}

/** PRD §7.4: company team, company side. */
@ApiTags('Company team')
@Controller()
export class CompanyTeamController {
  constructor(private readonly team: CompanyTeamService) {}

  @ApiOperation({ summary: 'Company profile' })
  @Get('companies/:companyId')
  async get(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const { company, version } = await this.team.getCompany(actor, id);
    setEtag(res, id, version);
    return company;
  }

  @ApiOperation({ summary: 'Edit company profile', description: 'Company Admin. Needs If-Match.' })
  @ApiZodBody(CompanyPatchBody)
  @ApiIfMatch()
  @Patch('companies/:companyId')
  async update(
    @CurrentActor() actor: Actor,
    @Param('companyId', UuidPipe) id: string,
    @IfMatch() ifMatch: string | undefined,
    @Body(new ZodPipe(CompanyPatchBody)) body: z.output<typeof CompanyPatchBody>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { company, version } = await this.team.updateCompany(actor, id, parseIfMatch(ifMatch, id), body);
    setEtag(res, id, version);
    return company;
  }

  @ApiOperation({ summary: 'Company members' })
  @Get('companies/:companyId/members')
  members(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) id: string) {
    return this.team.listMembers(actor, id);
  }

  @ApiOperation({ summary: 'Deactivate a member', description: '409 LAST_ADMIN for the last active admin.' })
  @Post('companies/:companyId/members/:userId/deactivation')
  @HttpCode(200)
  deactivate(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) id: string, @Param('userId', UuidPipe) userId: string) {
    return this.team.deactivateMember(actor, id, userId);
  }

  @ApiOperation({ summary: 'Change a member role' })
  @ApiZodBody(RoleBody)
  @Patch('companies/:companyId/members/:userId')
  changeRole(
    @CurrentActor() actor: Actor,
    @Param('companyId', UuidPipe) id: string,
    @Param('userId', UuidPipe) userId: string,
    @Body(new ZodPipe(RoleBody)) body: z.output<typeof RoleBody>,
  ) {
    return this.team.changeMemberRole(actor, id, userId, body.role);
  }

  @ApiOperation({ summary: 'Invite HR', description: '409 INVITATION_ALREADY_PENDING / ALREADY_A_MEMBER, 422 EMAIL_DOMAIN_NOT_ALLOWED, 403 COMPANY_NOT_ACTIVE.' })
  @ApiZodBody(HrInviteBody)
  @Idempotent()
  @Post('companies/:companyId/hr-invitations')
  @HttpCode(201)
  inviteHr(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) id: string, @Body(new ZodPipe(HrInviteBody)) body: z.output<typeof HrInviteBody>) {
    return this.team.inviteHr(actor, id, body);
  }

  @ApiOperation({ summary: 'HR invitations' })
  @Get('companies/:companyId/hr-invitations')
  listHrInvitations(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) id: string) {
    return this.team.listHrInvitations(actor, id);
  }

  @ApiOperation({ summary: 'Revoke an HR invitation' })
  @Post('companies/:companyId/hr-invitations/:invitationId/revocation')
  @HttpCode(200)
  revokeHr(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) id: string, @Param('invitationId', UuidPipe) invId: string) {
    return this.team.revokeHrInvitation(actor, id, invId);
  }

  @ApiOperation({ summary: 'Resend an HR invitation', description: 'New link; the old one stops working.' })
  @Post('companies/:companyId/hr-invitations/:invitationId/resend')
  @HttpCode(200)
  resendHr(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) id: string, @Param('invitationId', UuidPipe) invId: string) {
    return this.team.resendHrInvitation(actor, id, invId);
  }

  @ApiOperation({ summary: 'Pending membership requests' })
  @Get('companies/:companyId/membership-requests')
  requests(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) id: string) {
    return this.team.listMembershipRequests(actor, id);
  }

  @ApiOperation({ summary: 'Approve or reject a membership request' })
  @ApiZodBody(MembershipDecisionBody)
  @Post('companies/:companyId/membership-requests/:requestId/decision')
  @HttpCode(200)
  decide(
    @CurrentActor() actor: Actor,
    @Param('companyId', UuidPipe) id: string,
    @Param('requestId', UuidPipe) requestId: string,
    @Body(new ZodPipe(MembershipDecisionBody)) body: z.output<typeof MembershipDecisionBody>,
  ) {
    return this.team.decideMembership(actor, id, requestId, body);
  }

  @ApiOperation({ summary: 'Company email domains' })
  @Get('companies/:companyId/domains')
  domains(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) id: string) {
    return this.team.listDomains(actor, id);
  }

  @ApiOperation({ summary: 'Add an email domain', description: 'Free-mail domains → 422 EMAIL_DOMAIN_NOT_ALLOWED.' })
  @ApiZodBody(DomainBody)
  @Post('companies/:companyId/domains')
  @HttpCode(201)
  addDomain(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) id: string, @Body(new ZodPipe(DomainBody)) body: z.output<typeof DomainBody>) {
    return this.team.addDomain(actor, id, body.domain);
  }

  @ApiOperation({ summary: 'Remove an email domain' })
  @Delete('companies/:companyId/domains/:domainId')
  @HttpCode(204)
  async removeDomain(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) id: string, @Param('domainId', UuidPipe) domainId: string) {
    await this.team.removeDomain(actor, id, domainId);
  }

  @ApiOperation({ summary: 'My recruiter profile' })
  @Get('company-users/me/profile')
  async myProfile(@CurrentActor() actor: Actor, @Res({ passthrough: true }) res: Response) {
    const { profile, version } = await this.team.getMyProfile(actor);
    setEtag(res, actor.userId, version);
    return profile;
  }

  @ApiOperation({ summary: 'Edit my recruiter profile', description: 'Needs If-Match.' })
  @ApiZodBody(MyProfileBody)
  @ApiIfMatch()
  @Patch('company-users/me/profile')
  async updateMyProfile(
    @CurrentActor() actor: Actor,
    @IfMatch() ifMatch: string | undefined,
    @Body(new ZodPipe(MyProfileBody)) body: z.output<typeof MyProfileBody>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { profile, version } = await this.team.updateMyProfile(actor, parseIfMatch(ifMatch, actor.userId), body);
    setEtag(res, actor.userId, version);
    return profile;
  }
}

/** PRD §7.4: the public half of HR invitations. */
@ApiTags('Company team')
@Public()
@Controller('hr-invitations')
export class HrInvitationPublicController {
  constructor(private readonly team: CompanyTeamService) {}

  @ApiOperation({ summary: 'Describe an HR invitation', description: 'Company name and the locked email.' })
  @Get(':token')
  describe(@Param('token', new ZodPipe(zToken)) token: string) {
    return this.team.describeHrInvitation(token);
  }

  @ApiOperation({
    summary: 'Accept an HR invitation',
    description: 'New users set name and password; existing accounts confirm with their password. PENDING unless pre-approved.',
  })
  @ApiZodBody(AcceptBody)
  @Idempotent()
  @Post(':token/accept')
  @HttpCode(201)
  accept(@Param('token', new ZodPipe(zToken)) token: string, @Body(new ZodPipe(AcceptBody)) body: z.output<typeof AcceptBody>) {
    return this.team.acceptHrInvitation(token, body);
  }
}

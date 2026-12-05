import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import type { Actor } from '../../common/context/request-context';
import { zPageQuery } from '../../common/http/cursor';
import { IfMatch, parseIfMatch, setEtag } from '../../common/http/etag';
import { Idempotent } from '../../common/http/idempotency.interceptor';
import { ApiIfMatch, ApiZodBody, ApiZodQuery } from '../../common/http/openapi';
import { LIMITS, RateLimit } from '../../common/http/rate-limit';
import { CurrentActor, Roles } from '../../common/security/decorators';
import { UuidPipe, ZodPipe } from '../../common/validation/zod.pipe';
import { applicationStage, learnerType, rejectionReason, userStatus, withdrawalReason } from '../../db/schema';
import { ApplicationsService } from './applications.service';
import { OversightService } from './oversight.service';
import { TalentService } from './talent.service';

const zList = <T extends z.ZodType>(item: T) =>
  z.preprocess((v) => (v === undefined || Array.isArray(v) ? v : String(v).split(',').filter(Boolean)), z.array(item).max(50));

const ApplyBody = z.strictObject({ resumeId: z.uuid().optional(), coverLetter: z.string().trim().max(5000).optional() });
const MyAppsQuery = z.object({ ...zPageQuery, stage: z.enum(applicationStage.enumValues).optional() });
const WithdrawBody = z.strictObject({ reason: z.enum(withdrawalReason.enumValues), note: z.string().trim().max(1000).optional() });
const PipelineQuery = z.object({
  ...zPageQuery,
  stage: zList(z.enum(applicationStage.enumValues)).optional(),
  qualification: z.enum(['QUALIFIED', 'NOT_QUALIFIED']).optional(),
  query: z.string().trim().max(100).optional(),
  learnerType: z.enum(learnerType.enumValues).optional(),
  batchYear: z.coerce.number().int().optional(),
  sort: z.enum(['appliedAt', 'qualification', 'matchScore']).default('appliedAt'),
});
const CompanyApplicationsQuery = z.object({
  ...zPageQuery,
  stage: zList(z.enum(applicationStage.enumValues)).optional(),
  jobId: z.uuid().optional(),
  qualification: z.enum(['QUALIFIED', 'NOT_QUALIFIED']).optional(),
  query: z.string().trim().max(100).optional(),
  sort: z.enum(['appliedAt', 'updatedAt']).default('appliedAt'),
});
const StageCountsQuery = z.object({ jobId: z.uuid().optional() });
const zBool = z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean());
const StudentDirectoryQuery = z.object({
  ...zPageQuery,
  programId: z.uuid().optional(),
  cohort: z.string().trim().max(60).optional(),
  batchYear: z.coerce.number().int().optional(),
  learnerType: z.enum(learnerType.enumValues).optional(),
  status: z.enum(userStatus.enumValues).optional(),
  discoverable: zBool.optional(),
  placementStage: z.enum(applicationStage.enumValues).optional(),
  query: z.string().trim().max(100).optional(),
});
const PlacementQuery = z.object({
  ...zPageQuery,
  stage: zList(z.enum(applicationStage.enumValues)).optional(),
  companyId: z.uuid().optional(),
  jobId: z.uuid().optional(),
  programId: z.uuid().optional(),
  cohort: z.string().trim().max(60).optional(),
  batchYear: z.coerce.number().int().optional(),
  learnerType: z.enum(learnerType.enumValues).optional(),
  query: z.string().trim().max(100).optional(),
});
const TransitionBody = z.strictObject({
  toStage: z.enum(applicationStage.enumValues),
  reasonCode: z.enum(rejectionReason.enumValues).optional(),
  messageToCandidate: z.string().trim().max(2000).optional(),
  notify: z.boolean().default(true),
});
const BulkBody = z.strictObject({
  applicationIds: z.array(z.uuid()).min(1).max(300),
  toStage: z.enum(applicationStage.enumValues),
  reasonCode: z.enum(rejectionReason.enumValues).optional(),
  messageToCandidate: z.string().trim().max(2000).optional(),
  notify: z.boolean().default(true),
});
const NoteBody = z.strictObject({ body: z.string().trim().min(1).max(5000) });
const TalentQuery = z.object({
  ...zPageQuery,
  skillIds: zList(z.uuid()).optional(),
  programId: z.uuid().optional(),
  learnerType: z.enum(learnerType.enumValues).optional(),
  cohort: z.string().trim().max(60).optional(),
  batchYear: z.coerce.number().int().optional(),
  minTotalExperienceMonths: z.coerce.number().int().min(0).optional(),
  location: z.string().trim().max(100).optional(),
  query: z.string().trim().max(100).optional(),
});
const JobInviteBody = z.strictObject({ jobId: z.uuid(), message: z.string().trim().max(1000).optional() });
const GrantBody = z.strictObject({ jobId: z.uuid(), reason: z.string().trim().min(10).max(1000) });

/** PRD §7.6: a student's own applications. */
@ApiTags('Applications (student)')
@Roles('STUDENT')
@Controller()
export class StudentApplicationsController {
  constructor(private readonly apps: ApplicationsService) {}

  @ApiOperation({
    summary: 'Apply to a job',
    description:
      'resumeId defaults to the current resume. Errors: 422 PROFILE_INCOMPLETE (missingSections), 422 JOB_DEADLINE_PASSED, 409 JOB_NOT_OPEN, 409 FILE_SCAN_PENDING, 422 FILE_REJECTED, 409 APPLICATION_ALREADY_EXISTS, 409 REAPPLY_COOLDOWN (availableFrom).',
  })
  @ApiZodBody(ApplyBody)
  @RateLimit(LIMITS.apply)
  @Idempotent()
  @Post('jobs/:jobId/applications')
  @HttpCode(201)
  apply(@CurrentActor() actor: Actor, @Param('jobId', UuidPipe) jobId: string, @Body(new ZodPipe(ApplyBody)) body: z.output<typeof ApplyBody>) {
    return this.apps.apply(actor, jobId, body);
  }

  @ApiOperation({ summary: 'My applications' })
  @ApiZodQuery(MyAppsQuery)
  @Get('students/me/applications')
  list(@CurrentActor() actor: Actor, @Query(new ZodPipe(MyAppsQuery)) q: z.output<typeof MyAppsQuery>) {
    return this.apps.listMine(actor, q);
  }

  @ApiOperation({ summary: 'One of my applications', description: 'Includes stage history (no internal reason codes).' })
  @Get('applications/:applicationId')
  get(@CurrentActor() actor: Actor, @Param('applicationId', UuidPipe) id: string) {
    return this.apps.getMine(actor, id);
  }

  @ApiOperation({ summary: 'Withdraw', description: 'Any stage before HIRED; at OFFERED the reason is recorded as OFFER_DECLINED.' })
  @ApiZodBody(WithdrawBody)
  @Post('applications/:applicationId/withdrawal')
  @HttpCode(200)
  withdraw(@CurrentActor() actor: Actor, @Param('applicationId', UuidPipe) id: string, @Body(new ZodPipe(WithdrawBody)) body: z.output<typeof WithdrawBody>) {
    return this.apps.withdraw(actor, id, body);
  }
}

/** PRD §7.8: the recruiter pipeline. */
@ApiTags('Recruiter pipeline')
@Controller('companies/:companyId')
export class PipelineController {
  constructor(private readonly apps: ApplicationsService) {}

  @ApiOperation({ summary: "A job's applicants", description: 'sort=matchScore needs the ai_match_score flag (P2).' })
  @ApiZodQuery(PipelineQuery)
  @Get('jobs/:jobId/applications')
  list(
    @CurrentActor() actor: Actor,
    @Param('companyId', UuidPipe) companyId: string,
    @Param('jobId', UuidPipe) jobId: string,
    @Query(new ZodPipe(PipelineQuery)) q: z.output<typeof PipelineQuery>,
  ) {
    return this.apps.listForJob(actor, companyId, jobId, q);
  }

  @ApiOperation({
    summary: "All of a company's applicants",
    description: 'Across every job (PRD v4.1 §8.11a). Filter by stage (repeatable), jobId, qualification or name; sort=updatedAt lists the most recently moved first (Interview tracking).',
  })
  @ApiZodQuery(CompanyApplicationsQuery)
  @Get('applications')
  listAll(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) companyId: string, @Query(new ZodPipe(CompanyApplicationsQuery)) q: z.output<typeof CompanyApplicationsQuery>) {
    return this.apps.listForCompany(actor, companyId, q);
  }

  @ApiOperation({ summary: 'Applicants per stage', description: 'Counts for the whole company, or one job with ?jobId= (PRD v4.1 §8.11a).' })
  @ApiZodQuery(StageCountsQuery)
  @Get('applications/stage-counts')
  counts(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) companyId: string, @Query(new ZodPipe(StageCountsQuery)) q: z.output<typeof StageCountsQuery>) {
    return this.apps.stageCounts(actor, companyId, q.jobId);
  }

  @ApiOperation({ summary: 'One application', description: 'contact is null before the company reveal stage. ETag.' })
  @Get('applications/:applicationId')
  async get(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) companyId: string, @Param('applicationId', UuidPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const { view, version } = await this.apps.getForCompany(actor, companyId, id);
    setEtag(res, id, version);
    return view;
  }

  @ApiOperation({ summary: 'Stage history' })
  @Get('applications/:applicationId/stage-transitions')
  history(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) companyId: string, @Param('applicationId', UuidPipe) id: string) {
    return this.apps.history(actor, companyId, id);
  }

  @ApiOperation({
    summary: 'Move an applicant',
    description: 'Needs If-Match. Forward only (skips allowed); REJECTED from any open stage with a reasonCode.',
  })
  @ApiZodBody(TransitionBody)
  @ApiIfMatch()
  @Post('applications/:applicationId/stage-transitions')
  @HttpCode(200)
  async move(
    @CurrentActor() actor: Actor,
    @Param('companyId', UuidPipe) companyId: string,
    @Param('applicationId', UuidPipe) id: string,
    @IfMatch() ifMatch: string | undefined,
    @Body(new ZodPipe(TransitionBody)) body: z.output<typeof TransitionBody>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { view, version } = await this.apps.transition(actor, companyId, id, parseIfMatch(ifMatch, id), body);
    setEtag(res, id, version);
    return view;
  }

  @ApiOperation({ summary: 'Move many applicants (P1)', description: 'Each item succeeds or fails on its own.' })
  @ApiZodBody(BulkBody)
  @Post('applications/stage-transitions/bulk')
  @HttpCode(200)
  bulk(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) companyId: string, @Body(new ZodPipe(BulkBody)) body: z.output<typeof BulkBody>) {
    return this.apps.bulkTransition(actor, companyId, body);
  }

  @ApiOperation({ summary: 'Private notes', description: 'Visible to the company only.' })
  @Get('applications/:applicationId/notes')
  notes(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) companyId: string, @Param('applicationId', UuidPipe) id: string) {
    return this.apps.listNotes(actor, companyId, id);
  }

  @ApiOperation({ summary: 'Add a note' })
  @ApiZodBody(NoteBody)
  @Idempotent()
  @Post('applications/:applicationId/notes')
  @HttpCode(201)
  addNote(
    @CurrentActor() actor: Actor,
    @Param('companyId', UuidPipe) companyId: string,
    @Param('applicationId', UuidPipe) id: string,
    @Body(new ZodPipe(NoteBody)) body: z.output<typeof NoteBody>,
  ) {
    return this.apps.addNote(actor, companyId, id, body.body);
  }

  @ApiOperation({ summary: 'Edit my note' })
  @ApiZodBody(NoteBody)
  @Patch('applications/:applicationId/notes/:noteId')
  editNote(
    @CurrentActor() actor: Actor,
    @Param('companyId', UuidPipe) companyId: string,
    @Param('applicationId', UuidPipe) id: string,
    @Param('noteId', UuidPipe) noteId: string,
    @Body(new ZodPipe(NoteBody)) body: z.output<typeof NoteBody>,
  ) {
    return this.apps.editNote(actor, companyId, id, noteId, body.body);
  }

  @ApiOperation({ summary: 'Delete my note' })
  @Delete('applications/:applicationId/notes/:noteId')
  @HttpCode(204)
  async deleteNote(
    @CurrentActor() actor: Actor,
    @Param('companyId', UuidPipe) companyId: string,
    @Param('applicationId', UuidPipe) id: string,
    @Param('noteId', UuidPipe) noteId: string,
  ) {
    await this.apps.editNote(actor, companyId, id, noteId, null);
  }
}

/** PRD §7.8 / §8.12: talent search. */
@ApiTags('Talent search')
@Controller()
export class TalentController {
  constructor(private readonly talent: TalentService) {}

  @ApiOperation({ summary: 'Search talent', description: 'Discoverable, active students at or above the talent threshold, inside the company talentScope.' })
  @ApiZodQuery(TalentQuery)
  @Get('companies/:companyId/talent')
  search(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) companyId: string, @Query(new ZodPipe(TalentQuery)) q: z.output<typeof TalentQuery>) {
    return this.talent.search(actor, companyId, q);
  }

  @ApiOperation({ summary: 'Student public profile', description: 'No email, phone or date of birth. Views are logged and capped per company per day.' })
  @Get('students/:studentId/public-profile')
  profile(@CurrentActor() actor: Actor, @Param('studentId', UuidPipe) studentId: string) {
    return this.talent.publicProfile(actor, studentId);
  }

  @ApiOperation({ summary: 'Invite a student to apply (P1)' })
  @ApiZodBody(JobInviteBody)
  @Idempotent()
  @Post('companies/:companyId/talent/:studentId/job-invitations')
  @HttpCode(201)
  invite(
    @CurrentActor() actor: Actor,
    @Param('companyId', UuidPipe) companyId: string,
    @Param('studentId', UuidPipe) studentId: string,
    @Body(new ZodPipe(JobInviteBody)) body: z.output<typeof JobInviteBody>,
  ) {
    return this.talent.inviteToApply(actor, companyId, studentId, body);
  }
}

/** PRD §8.10: one-off reapply exceptions. */
@ApiTags('Admin: students')
@Roles('PORTAL_HR', 'MASTER_ADMIN')
@Controller('admin/students/:studentId/reapply-grants')
export class ReapplyGrantsController {
  constructor(private readonly apps: ApplicationsService) {}

  @ApiOperation({ summary: 'Allow one more application to a job', description: 'Used once; lapses after 14 days.' })
  @ApiZodBody(GrantBody)
  @Idempotent()
  @Post()
  @HttpCode(201)
  grant(@CurrentActor() actor: Actor, @Param('studentId', UuidPipe) studentId: string, @Body(new ZodPipe(GrantBody)) body: z.output<typeof GrantBody>) {
    return this.apps.grantReapply(actor, studentId, body);
  }

  @ApiOperation({ summary: "A student's reapply grants" })
  @Get()
  list(@Param('studentId', UuidPipe) studentId: string) {
    return this.apps.listGrants(studentId);
  }
}

/** PRD v4.1 §7.11: HiLabs-side student directory and profile (read-only). */
@ApiTags('Admin: students')
@Roles('PORTAL_HR', 'MASTER_ADMIN')
@Controller('admin/students')
export class AdminStudentsController {
  constructor(private readonly oversight: OversightService) {}

  @ApiOperation({
    summary: 'Student directory',
    description: 'Every student account with completion and furthest placement stage. HiLabs HR sees placement data only for assigned companies.',
  })
  @ApiZodQuery(StudentDirectoryQuery)
  @Get()
  list(@CurrentActor() actor: Actor, @Query(new ZodPipe(StudentDirectoryQuery)) q: z.output<typeof StudentDirectoryQuery>) {
    return this.oversight.listStudents(actor, q);
  }

  @ApiOperation({ summary: 'One student', description: 'Profile without phone or date of birth, account status and the completion breakdown.' })
  @Get(':studentId')
  get(@CurrentActor() actor: Actor, @Param('studentId', UuidPipe) studentId: string) {
    return this.oversight.getStudent(actor, studentId);
  }

  @ApiOperation({ summary: "A student's applications", description: 'Read-only history, newest first. HiLabs HR: assigned companies only.' })
  @ApiZodQuery(z.object(zPageQuery))
  @Get(':studentId/applications')
  applications(@CurrentActor() actor: Actor, @Param('studentId', UuidPipe) studentId: string, @Query(new ZodPipe(z.object(zPageQuery))) q: { limit: number; cursor?: string }) {
    return this.oversight.studentApplications(actor, studentId, q);
  }
}

/** PRD v4.1 §7.11: placement tracking across companies (read-only, never includes notes). */
@ApiTags('Admin: placements')
@Roles('PORTAL_HR', 'MASTER_ADMIN')
@Controller('admin/applications')
export class AdminApplicationsController {
  constructor(private readonly oversight: OversightService) {}

  @ApiOperation({ summary: 'Placement tracking', description: 'Applications across companies, most recently moved first. HiLabs HR: assigned companies only.' })
  @ApiZodQuery(PlacementQuery)
  @Get()
  list(@CurrentActor() actor: Actor, @Query(new ZodPipe(PlacementQuery)) q: z.output<typeof PlacementQuery>) {
    return this.oversight.listApplications(actor, q);
  }

  @ApiOperation({ summary: 'One application with its stage history', description: 'No recruiter notes (PRD §8.11).' })
  @Get(':applicationId')
  get(@CurrentActor() actor: Actor, @Param('applicationId', UuidPipe) id: string) {
    return this.oversight.getApplication(actor, id);
  }
}

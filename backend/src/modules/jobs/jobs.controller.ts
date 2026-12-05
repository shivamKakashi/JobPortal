import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import type { Actor } from '../../common/context/request-context';
import { zPageQuery } from '../../common/http/cursor';
import { IfMatch, parseIfMatch, setEtag } from '../../common/http/etag';
import { Idempotent } from '../../common/http/idempotency.interceptor';
import { ApiIfMatch, ApiZodBody, ApiZodQuery } from '../../common/http/openapi';
import { CurrentActor, Roles } from '../../common/security/decorators';
import { UuidPipe, ZodPipe } from '../../common/validation/zod.pipe';
import { employmentType, jobStatus, learnerType, salaryPeriod, workMode } from '../../db/schema';
import { JobsService } from './jobs.service';

const zMoney = z.union([z.number().nonnegative(), z.string().regex(/^\d{1,10}(\.\d{1,2})?$/)]).transform((v) => Number(v).toFixed(2));
const zList = <T extends z.ZodType>(item: T) =>
  z.preprocess((v) => (v === undefined || Array.isArray(v) ? v : String(v).split(',').filter(Boolean)), z.array(item).max(50));

const JobBody = z.strictObject({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().min(1).max(20_000),
  employmentType: z.enum(employmentType.enumValues),
  workMode: z.enum(workMode.enumValues),
  locations: z.array(z.string().trim().min(1).max(100)).max(20).default([]),
  openings: z.number().int().min(1).max(10_000).default(1),
  salary: z
    .strictObject({
      min: zMoney.nullable().optional(),
      max: zMoney.nullable().optional(),
      currency: z.string().trim().length(3).toUpperCase().default('INR'),
      period: z.enum(salaryPeriod.enumValues).nullable().optional(),
      visible: z.boolean().default(true),
    })
    .nullable()
    .optional(),
  skills: z.array(z.strictObject({ skillId: z.uuid(), mandatory: z.boolean().default(false) })).max(30).default([]),
  minExperienceMonths: z.number().int().min(0).max(600).default(0),
  countInternships: z.boolean().default(false),
  eligibility: z
    .strictObject({
      batchYears: z.array(z.number().int().min(1990).max(2100)).max(20).default([]),
      programIds: z.array(z.uuid()).max(50).default([]),
      learnerTypes: z.array(z.enum(learnerType.enumValues)).max(2).default([]),
    })
    .default({ batchYears: [], programIds: [], learnerTypes: [] }),
  applicationDeadline: z.iso.datetime({ offset: true }),
});

// PATCH: same fields, all optional and without defaults (a default would overwrite stored values).
const JobPatch = z.strictObject({
  title: JobBody.shape.title.optional(),
  description: JobBody.shape.description.optional(),
  employmentType: JobBody.shape.employmentType.optional(),
  workMode: JobBody.shape.workMode.optional(),
  locations: z.array(z.string().trim().min(1).max(100)).max(20).optional(),
  openings: z.number().int().min(1).max(10_000).optional(),
  salary: JobBody.shape.salary,
  skills: z.array(z.strictObject({ skillId: z.uuid(), mandatory: z.boolean() })).max(30).optional(),
  minExperienceMonths: z.number().int().min(0).max(600).optional(),
  countInternships: z.boolean().optional(),
  eligibility: z
    .strictObject({
      batchYears: z.array(z.number().int()).max(20).optional(),
      programIds: z.array(z.uuid()).max(50).optional(),
      learnerTypes: z.array(z.enum(learnerType.enumValues)).max(2).optional(),
    })
    .optional(),
  applicationDeadline: z.iso.datetime({ offset: true }).optional(),
});

const SearchQuery = z.object({
  ...zPageQuery,
  query: z.string().trim().max(100).optional(),
  skillIds: zList(z.uuid()).optional(),
  workMode: z.enum(workMode.enumValues).optional(),
  employmentType: z.enum(employmentType.enumValues).optional(),
  location: z.string().trim().max(100).optional(),
  companyId: z.uuid().optional(),
  postedAfter: z.iso.datetime({ offset: true }).optional(),
  sort: z.enum(['recent', 'deadline']).default('recent'),
});
const CompanyJobsQuery = z.object({ ...zPageQuery, status: z.enum(jobStatus.enumValues).optional() });
const CloseBody = z.strictObject({ reason: z.string().trim().max(500).optional() });

/** PRD §7.7: what students (and any signed-in user) browse. */
@ApiTags('Jobs')
@Controller()
export class JobsController {
  constructor(private readonly jobs: JobsService) {}

  @ApiOperation({ summary: 'Search open jobs', description: 'Students only see jobs whose eligibility includes them.' })
  @ApiZodQuery(SearchQuery)
  @Get('jobs')
  search(@CurrentActor() actor: Actor, @Query(new ZodPipe(SearchQuery)) q: z.output<typeof SearchQuery>) {
    return this.jobs.search(actor, q);
  }

  @ApiOperation({ summary: 'Job detail' })
  @Get('jobs/:jobId')
  get(@CurrentActor() actor: Actor, @Param('jobId', UuidPipe) jobId: string) {
    return this.jobs.getForViewer(actor, jobId);
  }

  @ApiOperation({ summary: 'My saved jobs' })
  @Roles('STUDENT')
  @Get('students/me/saved-jobs')
  saved(@CurrentActor() actor: Actor) {
    return this.jobs.listSaved(actor);
  }

  @ApiOperation({ summary: 'Save a job' })
  @Roles('STUDENT')
  @Put('students/me/saved-jobs/:jobId')
  @HttpCode(204)
  async save(@CurrentActor() actor: Actor, @Param('jobId', UuidPipe) jobId: string) {
    await this.jobs.save(actor, jobId);
  }

  @ApiOperation({ summary: 'Unsave a job' })
  @Roles('STUDENT')
  @Delete('students/me/saved-jobs/:jobId')
  @HttpCode(204)
  async unsave(@CurrentActor() actor: Actor, @Param('jobId', UuidPipe) jobId: string) {
    await this.jobs.unsave(actor, jobId);
  }
}

/** PRD §7.7: a company's own jobs. */
@ApiTags('Company jobs')
@Controller('companies/:companyId/jobs')
export class CompanyJobsController {
  constructor(private readonly jobs: JobsService) {}

  private send(res: Response, out: { job: { id: string }; version: number }) {
    setEtag(res, out.job.id, out.version);
    return out.job;
  }

  @ApiOperation({ summary: 'Create a job (DRAFT)', description: 'Returns an ETag.' })
  @ApiZodBody(JobBody)
  @Idempotent()
  @Post()
  @HttpCode(201)
  async create(
    @CurrentActor() actor: Actor,
    @Param('companyId', UuidPipe) companyId: string,
    @Body(new ZodPipe(JobBody)) body: z.output<typeof JobBody>,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.send(res, await this.jobs.create(actor, companyId, body));
  }

  @ApiOperation({ summary: "Company's jobs", description: 'Every status, with application counts.' })
  @ApiZodQuery(CompanyJobsQuery)
  @Get()
  list(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) companyId: string, @Query(new ZodPipe(CompanyJobsQuery)) q: z.output<typeof CompanyJobsQuery>) {
    return this.jobs.listForCompany(actor, companyId, q);
  }

  @ApiOperation({ summary: 'One company job' })
  @Get(':jobId')
  async get(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) companyId: string, @Param('jobId', UuidPipe) jobId: string, @Res({ passthrough: true }) res: Response) {
    return this.send(res, await this.jobs.getForCompany(actor, companyId, jobId));
  }

  @ApiOperation({ summary: 'Edit a job', description: 'Needs If-Match. Changing skills or experience reruns qualification for open applications.' })
  @ApiZodBody(JobPatch)
  @ApiIfMatch()
  @Patch(':jobId')
  async update(
    @CurrentActor() actor: Actor,
    @Param('companyId', UuidPipe) companyId: string,
    @Param('jobId', UuidPipe) jobId: string,
    @IfMatch() ifMatch: string | undefined,
    @Body(new ZodPipe(JobPatch)) body: z.output<typeof JobPatch>,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.send(res, await this.jobs.update(actor, companyId, jobId, parseIfMatch(ifMatch, jobId), body));
  }

  @ApiOperation({ summary: 'Publish a draft', description: 'Needs an ACTIVE company, a future deadline and at least 1 skill.' })
  @Post(':jobId/publication')
  @HttpCode(200)
  async publish(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) companyId: string, @Param('jobId', UuidPipe) jobId: string, @Res({ passthrough: true }) res: Response) {
    return this.send(res, await this.jobs.publish(actor, companyId, jobId));
  }

  @ApiOperation({ summary: 'Close a published job', description: 'Applications stay so the pipeline can finish.' })
  @ApiZodBody(CloseBody)
  @Post(':jobId/closure')
  @HttpCode(200)
  async close(
    @CurrentActor() actor: Actor,
    @Param('companyId', UuidPipe) companyId: string,
    @Param('jobId', UuidPipe) jobId: string,
    @Body(new ZodPipe(CloseBody)) body: z.output<typeof CloseBody>,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.send(res, await this.jobs.close(actor, companyId, jobId, body.reason));
  }

  @ApiOperation({ summary: 'Delete a draft' })
  @Delete(':jobId')
  @HttpCode(204)
  async remove(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) companyId: string, @Param('jobId', UuidPipe) jobId: string) {
    await this.jobs.remove(actor, companyId, jobId);
  }

  @ApiOperation({ summary: 'Duplicate a job as a new draft' })
  @Idempotent()
  @Post(':jobId/copies')
  @HttpCode(201)
  async copy(@CurrentActor() actor: Actor, @Param('companyId', UuidPipe) companyId: string, @Param('jobId', UuidPipe) jobId: string, @Res({ passthrough: true }) res: Response) {
    return this.send(res, await this.jobs.copy(actor, companyId, jobId));
  }
}

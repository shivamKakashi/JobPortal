import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import type { Actor } from '../../common/context/request-context';
import { zPageQuery } from '../../common/http/cursor';
import { Idempotent } from '../../common/http/idempotency.interceptor';
import { ApiZodBody, ApiZodQuery } from '../../common/http/openapi';
import { LIMITS, RateLimit } from '../../common/http/rate-limit';
import { CurrentActor, Public, Roles } from '../../common/security/decorators';
import { UuidPipe, zEmail, zPassword, zToken, ZodPipe } from '../../common/validation/zod.pipe';
import { allowlistStatus, learnerType, programStatus } from '../../db/schema';
import { AllowlistService } from './allowlist.service';

const GENERIC = { message: 'If this email is eligible, we have sent a link to continue.' };
const zName = z.string().trim().min(1).max(100);
const zLearner = z.enum(learnerType.enumValues);
const zProgramCode = z.string().trim().min(1).max(40);
const zBatchYear = z.number().int().min(1990).max(2100);
const zCohort = z.string().trim().min(1).max(60);

const RegistrationBody = z.strictObject({ email: zEmail });
const CompleteBody = z.strictObject({ token: zToken, password: zPassword, firstName: zName, lastName: zName });
const ImportBody = z.strictObject({
  fileId: z.uuid(),
  programCode: zProgramCode.optional(),
  cohort: zCohort.optional(),
  learnerType: zLearner.optional(),
  batchYear: zBatchYear.optional(),
});
const EntryBody = z.strictObject({
  email: zEmail,
  firstName: zName.optional(),
  lastName: zName.optional(),
  rollNumber: z.string().trim().max(60).optional(),
  learnerType: zLearner.optional(),
  programCode: zProgramCode.optional(),
  cohort: zCohort.optional(),
  batchYear: zBatchYear.optional(),
});
const AllowlistQuery = z.object({
  ...zPageQuery,
  status: z.enum(allowlistStatus.enumValues).optional(),
  learnerType: zLearner.optional(),
  programId: z.uuid().optional(),
  cohort: z.string().optional(),
  batchYear: z.coerce.number().int().optional(),
  query: z.string().trim().max(100).optional(),
});
const ProgramBody = z.strictObject({ code: z.string().trim().min(1).max(40).regex(/^[A-Za-z0-9_-]+$/), name: zName });
const ProgramPatch = z.strictObject({ name: zName.optional(), status: z.enum(programStatus.enumValues).optional() });
const ProgramsQuery = z.object({ status: z.enum(programStatus.enumValues).optional() });
const ReasonBody = z.strictObject({ reason: z.string().trim().min(3).max(1000).optional() });
const EnrollmentBody = z.strictObject({
  learnerType: zLearner.optional(),
  programCode: zProgramCode.optional(),
  programId: z.uuid().nullable().optional(),
  cohort: zCohort.nullable().optional(),
  batchYear: zBatchYear.nullable().optional(),
});

/** PRD §7.2 / §8.1: verify-first student signup. */
@ApiTags('Student signup')
@Public()
@Controller('student-registrations')
export class RegistrationController {
  constructor(private readonly allowlist: AllowlistService) {}

  @ApiOperation({ summary: 'Request a signup link', description: 'Always 202 with the same message.' })
  @ApiZodBody(RegistrationBody)
  @RateLimit(LIMITS.signupPerIp, LIMITS.signupPerEmail)
  @Post()
  @HttpCode(202)
  async request(@Body(new ZodPipe(RegistrationBody)) body: z.output<typeof RegistrationBody>) {
    await this.allowlist.requestRegistration(body.email);
    return GENERIC;
  }

  @ApiOperation({ summary: 'Describe a signup link', description: 'Email and prefilled names. 410 LINK_EXPIRED when used or expired.' })
  @Get(':token')
  describe(@Param('token', new ZodPipe(zToken)) token: string) {
    return this.allowlist.describeRegistration(token);
  }

  @ApiOperation({ summary: 'Finish signup', description: 'Creates the verified student account and signs in. 409 ALLOWLIST_UNAVAILABLE.' })
  @ApiZodBody(CompleteBody)
  @Idempotent()
  @Post('complete')
  @HttpCode(201)
  complete(@Body(new ZodPipe(CompleteBody)) body: z.output<typeof CompleteBody>, @Res({ passthrough: true }) res: Response) {
    return this.allowlist.completeRegistration(body, res);
  }
}

@ApiTags('Programs')
@Controller()
export class ProgramsController {
  constructor(private readonly allowlist: AllowlistService) {}

  @ApiOperation({ summary: 'Program catalog' })
  @ApiZodQuery(ProgramsQuery)
  @Get('programs')
  list(@Query(new ZodPipe(ProgramsQuery)) q: z.output<typeof ProgramsQuery>) {
    return this.allowlist.listPrograms(q.status);
  }

  @ApiOperation({ summary: 'Create a program' })
  @ApiZodBody(ProgramBody)
  @Roles('PORTAL_HR', 'MASTER_ADMIN')
  @Idempotent()
  @Post('admin/programs')
  @HttpCode(201)
  create(@CurrentActor() actor: Actor, @Body(new ZodPipe(ProgramBody)) body: z.output<typeof ProgramBody>) {
    return this.allowlist.createProgram(actor, { code: body.code.toUpperCase(), name: body.name });
  }

  @ApiOperation({ summary: 'Rename a program or mark it COMPLETED' })
  @ApiZodBody(ProgramPatch)
  @Roles('PORTAL_HR', 'MASTER_ADMIN')
  @Patch('admin/programs/:programId')
  update(@Param('programId', UuidPipe) programId: string, @Body(new ZodPipe(ProgramPatch)) body: z.output<typeof ProgramPatch>) {
    return this.allowlist.updateProgram(programId, body);
  }
}

/** HiLabs HR: allowlist, imports and student accounts (PRD §7.2). */
@ApiTags('Admin: students')
@Roles('PORTAL_HR', 'MASTER_ADMIN')
@Controller('admin')
export class AdminAllowlistController {
  constructor(private readonly allowlist: AllowlistService) {}

  @ApiOperation({
    summary: 'Import an allowlist CSV',
    description: 'Upload with POST /files/uploads (purpose ALLOWLIST_CSV) first. Columns: email, firstName, lastName, rollNumber, learnerType, programCode, cohort, batchYear.',
  })
  @ApiZodBody(ImportBody)
  @Idempotent()
  @Post('student-email-imports')
  @HttpCode(202)
  startImport(@CurrentActor() actor: Actor, @Body(new ZodPipe(ImportBody)) body: z.output<typeof ImportBody>) {
    return this.allowlist.startImport(actor, body);
  }

  @ApiOperation({ summary: 'Import status and per-row report' })
  @Get('student-email-imports/:importId')
  getImport(@Param('importId', UuidPipe) importId: string) {
    return this.allowlist.getImport(importId);
  }

  @ApiOperation({ summary: 'List allowlist entries' })
  @ApiZodQuery(AllowlistQuery)
  @Get('student-allowlist')
  list(@Query(new ZodPipe(AllowlistQuery)) q: z.output<typeof AllowlistQuery>) {
    return this.allowlist.listAllowlist(q);
  }

  @ApiOperation({ summary: 'Add one email to the allowlist' })
  @ApiZodBody(EntryBody)
  @Idempotent()
  @Post('student-allowlist')
  @HttpCode(201)
  add(@CurrentActor() actor: Actor, @Body(new ZodPipe(EntryBody)) body: z.output<typeof EntryBody>) {
    return this.allowlist.addEntry(actor, body);
  }

  @ApiOperation({ summary: 'Revoke an AVAILABLE entry', description: 'Never deletes an existing account.' })
  @Post('student-allowlist/:entryId/revocation')
  @HttpCode(200)
  revoke(@CurrentActor() actor: Actor, @Param('entryId', UuidPipe) entryId: string) {
    return this.allowlist.revokeEntry(actor, entryId);
  }

  @ApiOperation({ summary: 'Deactivate a student', description: 'Signs out every session.' })
  @ApiZodBody(ReasonBody)
  @Post('students/:userId/deactivation')
  @HttpCode(200)
  deactivate(@CurrentActor() actor: Actor, @Param('userId', UuidPipe) userId: string, @Body(new ZodPipe(ReasonBody)) body: z.output<typeof ReasonBody>) {
    return this.allowlist.setStudentActive(actor, userId, false, body.reason);
  }

  @ApiOperation({ summary: 'Reactivate a student' })
  @ApiZodBody(ReasonBody)
  @Post('students/:userId/reactivation')
  @HttpCode(200)
  reactivate(@CurrentActor() actor: Actor, @Param('userId', UuidPipe) userId: string, @Body(new ZodPipe(ReasonBody)) body: z.output<typeof ReasonBody>) {
    return this.allowlist.setStudentActive(actor, userId, true, body.reason);
  }

  @ApiOperation({ summary: 'Fix program, cohort, batch year or learner type' })
  @ApiZodBody(EnrollmentBody)
  @Patch('students/:userId/enrollment')
  enrollment(@Param('userId', UuidPipe) userId: string, @Body(new ZodPipe(EnrollmentBody)) body: z.output<typeof EnrollmentBody>) {
    return this.allowlist.updateEnrollment(userId, body);
  }
}

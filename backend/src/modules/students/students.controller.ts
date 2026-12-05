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
import { employmentType, experienceLevel, experienceType, workMode } from '../../db/schema';
import { ChildKind, StudentProfileService } from './student-profile.service';

const zText = (max: number) => z.string().trim().max(max);
const zDate = z.iso.date();
const zUrl = z.url().max(500);
const zPhone = z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/, 'Not a phone number');

const ProfilePatch = z.strictObject({
  firstName: z.string().trim().min(1).max(100).optional(),
  lastName: z.string().trim().min(1).max(100).optional(),
  phone: zPhone.nullable().optional(),
  headline: zText(200).nullable().optional(),
  bio: zText(3000).nullable().optional(),
  location: zText(200).nullable().optional(),
  dateOfBirth: zDate.nullable().optional(),
  profilePhotoFileId: z.uuid().nullable().optional(),
  profileData: z
    .strictObject({ githubUrl: zUrl.optional(), linkedinUrl: zUrl.optional(), portfolioUrl: zUrl.optional() })
    .optional(),
  experienceLevel: z.enum(experienceLevel.enumValues).nullable().optional(),
  discoverable: z.boolean().optional(),
});
const PreferencesBody = z.strictObject({
  preferredLocations: z.array(zText(100).min(1)).max(20).default([]),
  workModes: z.array(z.enum(workMode.enumValues)).max(3).default([]),
  employmentTypes: z.array(z.enum(employmentType.enumValues)).max(4).default([]),
  expectedSalaryMin: z.number().int().min(0).max(100_000_000).nullable().default(null),
  expectedSalaryCurrency: z.string().trim().length(3).toUpperCase().default('INR'),
  availableFrom: zDate.nullable().default(null),
  openToRelocate: z.boolean().default(false),
});
const SkillsBody = z.strictObject({ skillIds: z.array(z.uuid()).max(50) });

const EducationBody = z.strictObject({
  institution: z.string().trim().min(1).max(200),
  degree: zText(150).nullable().optional(),
  fieldOfStudy: zText(150).nullable().optional(),
  startDate: zDate,
  endDate: zDate.nullable().optional(),
  grade: zText(50).nullable().optional(),
  description: zText(2000).nullable().optional(),
});
const ExperienceBody = z.strictObject({
  companyName: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(150),
  type: z.enum(experienceType.enumValues),
  location: zText(200).nullable().optional(),
  startDate: zDate,
  endDate: zDate.nullable().optional(),
  isCurrent: z.boolean().optional(),
  description: zText(3000).nullable().optional(),
});
const ProjectBody = z.strictObject({
  title: z.string().trim().min(1).max(200),
  description: zText(3000).nullable().optional(),
  url: zUrl.nullable().optional(),
  repoUrl: zUrl.nullable().optional(),
  technologies: z.array(zText(60).min(1)).max(30).optional(),
  startDate: zDate.nullable().optional(),
  endDate: zDate.nullable().optional(),
});
const CertificationBody = z.strictObject({
  name: z.string().trim().min(1).max(200),
  issuer: zText(200).nullable().optional(),
  issueDate: zDate.nullable().optional(),
  expiryDate: zDate.nullable().optional(),
  credentialId: zText(200).nullable().optional(),
  credentialUrl: zUrl.nullable().optional(),
});

const ResumeBody = z.strictObject({ fileId: z.uuid(), label: zText(100).optional(), makeCurrent: z.boolean().default(false) });
const SkillQuery = z.object({ ...zPageQuery, query: z.string().trim().max(60).optional() });
const SkillBody = z.strictObject({ name: z.string().trim().min(1).max(60) });
const SkillPatch = z
  .strictObject({ name: z.string().trim().min(1).max(60).optional(), mergeIntoSkillId: z.uuid().optional() })
  .refine((b) => !!b.name !== !!b.mergeIntoSkillId, { message: 'Send either name or mergeIntoSkillId' });

const skillsTag = (userId: string) => `${userId}:skills`;
const prefsTag = (userId: string) => `${userId}:preferences`;

/** PRD §7.6: the student's own profile, sections and resumes. */
@ApiTags('Student profile')
@Roles('STUDENT')
@Controller('students/me')
export class StudentProfileController {
  constructor(private readonly profiles: StudentProfileService) {}

  @ApiOperation({ summary: 'My profile', description: 'Includes read-only learner fields and totalExperienceMonths. ETag.' })
  @Get('profile')
  async get(@CurrentActor() actor: Actor, @Res({ passthrough: true }) res: Response) {
    const { profile, version } = await this.profiles.getProfile(actor);
    setEtag(res, actor.userId, version);
    return profile;
  }

  @ApiOperation({ summary: 'Edit my profile', description: 'Needs If-Match. experienceYears/Months are not accepted (422).' })
  @ApiZodBody(ProfilePatch)
  @ApiIfMatch()
  @Patch('profile')
  async patch(
    @CurrentActor() actor: Actor,
    @IfMatch() ifMatch: string | undefined,
    @Body(new ZodPipe(ProfilePatch)) body: z.output<typeof ProfilePatch>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { profile, version } = await this.profiles.updateProfile(actor, parseIfMatch(ifMatch, actor.userId), body);
    setEtag(res, actor.userId, version);
    return profile;
  }

  @ApiOperation({ summary: 'Profile completion', description: 'Weighted score with per-section detail (PRD §4).' })
  @Get('profile/completion')
  completion(@CurrentActor() actor: Actor) {
    return this.profiles.getCompletion(actor);
  }

  @ApiOperation({ summary: 'Job preferences' })
  @Get('preferences')
  async preferences(@CurrentActor() actor: Actor, @Res({ passthrough: true }) res: Response) {
    const { preferences, version } = await this.profiles.getPreferences(actor);
    setEtag(res, prefsTag(actor.userId), version);
    return preferences;
  }

  @ApiOperation({ summary: 'Replace job preferences', description: 'Needs If-Match.' })
  @ApiZodBody(PreferencesBody)
  @ApiIfMatch()
  @Put('preferences')
  async putPreferences(
    @CurrentActor() actor: Actor,
    @IfMatch() ifMatch: string | undefined,
    @Body(new ZodPipe(PreferencesBody)) body: z.output<typeof PreferencesBody>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { preferences, version } = await this.profiles.putPreferences(actor, parseIfMatch(ifMatch, prefsTag(actor.userId)), body);
    setEtag(res, prefsTag(actor.userId), version);
    return preferences;
  }

  @ApiOperation({ summary: 'My skills' })
  @Get('skills')
  async skills(@CurrentActor() actor: Actor, @Res({ passthrough: true }) res: Response) {
    const { skills, version } = await this.profiles.getSkills(actor);
    setEtag(res, skillsTag(actor.userId), version);
    return skills;
  }

  @ApiOperation({ summary: 'Replace my skills', description: 'Needs If-Match. Up to 50 catalog skill ids.' })
  @ApiZodBody(SkillsBody)
  @ApiIfMatch()
  @Put('skills')
  async putSkills(
    @CurrentActor() actor: Actor,
    @IfMatch() ifMatch: string | undefined,
    @Body(new ZodPipe(SkillsBody)) body: z.output<typeof SkillsBody>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { skills, version } = await this.profiles.putSkills(actor, parseIfMatch(ifMatch, skillsTag(actor.userId)), body.skillIds);
    setEtag(res, skillsTag(actor.userId), version);
    return skills;
  }

  // Educations, experiences, projects, certifications share one shape: list, add, edit, delete.

  @ApiOperation({ summary: 'List educations' })
  @Get('educations')
  listEducations(@CurrentActor() a: Actor) {
    return this.profiles.listChildren(a, 'educations');
  }
  @ApiOperation({ summary: 'Add an education' })
  @ApiZodBody(EducationBody)
  @Post('educations')
  @HttpCode(201)
  addEducation(@CurrentActor() a: Actor, @Body(new ZodPipe(EducationBody)) b: z.output<typeof EducationBody>) {
    return this.profiles.createChild(a, 'educations', b);
  }
  @ApiOperation({ summary: 'Edit an education' })
  @ApiZodBody(EducationBody.partial())
  @Patch('educations/:id')
  editEducation(@CurrentActor() a: Actor, @Param('id', UuidPipe) id: string, @Body(new ZodPipe(EducationBody.partial())) b: Record<string, unknown>) {
    return this.profiles.updateChild(a, 'educations', id, b);
  }
  @ApiOperation({ summary: 'Delete an education' })
  @Delete('educations/:id')
  @HttpCode(204)
  async deleteEducation(@CurrentActor() a: Actor, @Param('id', UuidPipe) id: string) {
    await this.profiles.deleteChild(a, 'educations', id);
  }

  @ApiOperation({ summary: 'List experiences' })
  @Get('experiences')
  listExperiences(@CurrentActor() a: Actor) {
    return this.profiles.listChildren(a, 'experiences');
  }
  @ApiOperation({ summary: 'Add an experience', description: 'A current role has no end date; otherwise end ≥ start (422 INVALID_DATE_RANGE).' })
  @ApiZodBody(ExperienceBody)
  @Post('experiences')
  @HttpCode(201)
  addExperience(@CurrentActor() a: Actor, @Body(new ZodPipe(ExperienceBody)) b: z.output<typeof ExperienceBody>) {
    return this.profiles.createChild(a, 'experiences', b);
  }
  @ApiOperation({ summary: 'Edit an experience' })
  @ApiZodBody(ExperienceBody.partial())
  @Patch('experiences/:id')
  editExperience(@CurrentActor() a: Actor, @Param('id', UuidPipe) id: string, @Body(new ZodPipe(ExperienceBody.partial())) b: Record<string, unknown>) {
    return this.profiles.updateChild(a, 'experiences', id, b);
  }
  @ApiOperation({ summary: 'Delete an experience' })
  @Delete('experiences/:id')
  @HttpCode(204)
  async deleteExperience(@CurrentActor() a: Actor, @Param('id', UuidPipe) id: string) {
    await this.profiles.deleteChild(a, 'experiences', id);
  }

  @ApiOperation({ summary: 'List projects' })
  @Get('projects')
  listProjects(@CurrentActor() a: Actor) {
    return this.profiles.listChildren(a, 'projects');
  }
  @ApiOperation({ summary: 'Add a project' })
  @ApiZodBody(ProjectBody)
  @Post('projects')
  @HttpCode(201)
  addProject(@CurrentActor() a: Actor, @Body(new ZodPipe(ProjectBody)) b: z.output<typeof ProjectBody>) {
    return this.profiles.createChild(a, 'projects', b);
  }
  @ApiOperation({ summary: 'Edit a project' })
  @ApiZodBody(ProjectBody.partial())
  @Patch('projects/:id')
  editProject(@CurrentActor() a: Actor, @Param('id', UuidPipe) id: string, @Body(new ZodPipe(ProjectBody.partial())) b: Record<string, unknown>) {
    return this.profiles.updateChild(a, 'projects', id, b);
  }
  @ApiOperation({ summary: 'Delete a project' })
  @Delete('projects/:id')
  @HttpCode(204)
  async deleteProject(@CurrentActor() a: Actor, @Param('id', UuidPipe) id: string) {
    await this.profiles.deleteChild(a, 'projects', id);
  }

  @ApiOperation({ summary: 'List certifications' })
  @Get('certifications')
  listCertifications(@CurrentActor() a: Actor) {
    return this.profiles.listChildren(a, 'certifications');
  }
  @ApiOperation({ summary: 'Add a certification' })
  @ApiZodBody(CertificationBody)
  @Post('certifications')
  @HttpCode(201)
  addCertification(@CurrentActor() a: Actor, @Body(new ZodPipe(CertificationBody)) b: z.output<typeof CertificationBody>) {
    return this.profiles.createChild(a, 'certifications', b);
  }
  @ApiOperation({ summary: 'Edit a certification' })
  @ApiZodBody(CertificationBody.partial())
  @Patch('certifications/:id')
  editCertification(@CurrentActor() a: Actor, @Param('id', UuidPipe) id: string, @Body(new ZodPipe(CertificationBody.partial())) b: Record<string, unknown>) {
    return this.profiles.updateChild(a, 'certifications', id, b);
  }
  @ApiOperation({ summary: 'Delete a certification' })
  @Delete('certifications/:id')
  @HttpCode(204)
  async deleteCertification(@CurrentActor() a: Actor, @Param('id', UuidPipe) id: string) {
    await this.profiles.deleteChild(a, 'certifications', id);
  }

  @ApiOperation({ summary: 'My resumes' })
  @Get('resumes')
  resumes(@CurrentActor() actor: Actor) {
    return this.profiles.listResumes(actor);
  }

  @ApiOperation({ summary: 'Add a resume', description: 'Upload with purpose RESUME first. The first resume becomes current.' })
  @ApiZodBody(ResumeBody)
  @Idempotent()
  @Post('resumes')
  @HttpCode(201)
  addResume(@CurrentActor() actor: Actor, @Body(new ZodPipe(ResumeBody)) body: z.output<typeof ResumeBody>) {
    return this.profiles.addResume(actor, body);
  }

  @ApiOperation({ summary: 'Make a resume current' })
  @Put('resumes/:resumeId/current')
  current(@CurrentActor() actor: Actor, @Param('resumeId', UuidPipe) id: string) {
    return this.profiles.setCurrentResume(actor, id);
  }

  @ApiOperation({ summary: 'Parsed resume (P2)', description: 'Text, contact details, links, catalog skills and sections. Needs the resume_parsing flag.' })
  @Get('resumes/:resumeId/parsed')
  parsed(@CurrentActor() actor: Actor, @Param('resumeId', UuidPipe) id: string) {
    return this.profiles.parsedResume(actor, id);
  }

  @ApiOperation({
    summary: 'Delete a resume',
    description:
      '409 RESUME_IN_USE with `reason`: CURRENT_RESUME, or USED_BY_OPEN_APPLICATIONS plus `applications` [{ applicationId, jobTitle, companyName, stage }].',
  })
  @Delete('resumes/:resumeId')
  @HttpCode(204)
  async deleteResume(@CurrentActor() actor: Actor, @Param('resumeId', UuidPipe) id: string) {
    await this.profiles.deleteResume(actor, id);
  }
}

/** Skill catalog shared by profiles and jobs. */
@ApiTags('Skills')
@Controller()
export class SkillsController {
  constructor(private readonly profiles: StudentProfileService) {}

  @ApiOperation({ summary: 'Search the skill catalog' })
  @ApiZodQuery(SkillQuery)
  @Get('skills')
  search(@Query(new ZodPipe(SkillQuery)) q: z.output<typeof SkillQuery>) {
    return this.profiles.searchSkills(q);
  }

  @ApiOperation({ summary: 'Add a catalog skill', description: '409 SKILL_ALREADY_EXISTS for a duplicate name.' })
  @ApiZodBody(SkillBody)
  @Roles('PORTAL_HR', 'MASTER_ADMIN')
  @Post('admin/skills')
  @HttpCode(201)
  create(@CurrentActor() actor: Actor, @Body(new ZodPipe(SkillBody)) body: z.output<typeof SkillBody>) {
    return this.profiles.createSkill(actor, body.name);
  }

  @ApiOperation({ summary: 'Rename or merge a skill', description: 'Merging moves every student and job to the target skill.' })
  @ApiZodBody(SkillPatch)
  @Roles('PORTAL_HR', 'MASTER_ADMIN')
  @Patch('admin/skills/:skillId')
  update(@Param('skillId', UuidPipe) id: string, @Body(new ZodPipe(SkillPatch)) body: z.output<typeof SkillPatch>) {
    return this.profiles.updateSkill(id, body);
  }
}


import { Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, ilike, inArray, isNull, sql } from 'drizzle-orm';
import type { Actor } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { Keyset } from '../../common/http/paging';
import { DbService, Queryable } from '../../db/db.service';
import {
  applications,
  companies,
  files,
  jobSkills,
  jobs,
  programs,
  resumeParses,
  skills,
  studentCertifications,
  studentEducations,
  studentExperiences,
  studentPreferences,
  studentProfiles,
  studentProjects,
  studentResumes,
  studentSkills,
  users,
} from '../../db/schema';
import { FilesService } from '../files/files.service';
import { FeatureFlagsService } from '../settings/feature-flags.service';
import { PlatformSettingsService } from '../settings/platform-settings.service';
import { extractText, parseResumeText } from './resume-parser';
import { Completion, computeCompletion, ProfileBundle, totalExperienceMonths } from './profile-metrics';

export const CHILD_TABLES = {
  educations: studentEducations,
  experiences: studentExperiences,
  projects: studentProjects,
  certifications: studentCertifications,
} as const;
export type ChildKind = keyof typeof CHILD_TABLES;

const MAX_CHILDREN = 30;
const MAX_RESUMES = 5;

export function normalizeSkillName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

type Profile = typeof studentProfiles.$inferSelect;

@Injectable()
export class StudentProfileService {
  constructor(
    private readonly dbs: DbService,
    private readonly settings: PlatformSettingsService,
    private readonly files: FilesService,
    private readonly flags: FeatureFlagsService,
  ) {}

  // ───────────── shared loaders (also used by applications and talent search) ─────────────

  async loadBundle(q: Queryable, userId: string): Promise<ProfileBundle> {
    const [profile] = await q.select().from(studentProfiles).where(eq(studentProfiles.userId, userId)).limit(1);
    if (!profile) throw new AppError('NOT_FOUND', 'Student profile not found');
    const [educations, experiences, projects, skillRows] = await Promise.all([
      q.select().from(studentEducations).where(eq(studentEducations.userId, userId)).orderBy(desc(studentEducations.startDate)),
      q.select().from(studentExperiences).where(eq(studentExperiences.userId, userId)).orderBy(desc(studentExperiences.startDate)),
      q.select().from(studentProjects).where(eq(studentProjects.userId, userId)).orderBy(desc(studentProjects.createdAt)),
      q
        .select({ skillId: skills.id, name: skills.name })
        .from(studentSkills)
        .innerJoin(skills, eq(skills.id, studentSkills.skillId))
        .where(eq(studentSkills.userId, userId))
        .orderBy(asc(skills.name)),
    ]);
    let resumeFile = null;
    if (profile.currentResumeId) {
      const [r] = await q
        .select({ file: files })
        .from(studentResumes)
        .innerJoin(files, eq(files.id, studentResumes.fileId))
        .where(and(eq(studentResumes.id, profile.currentResumeId), isNull(studentResumes.deletedAt)))
        .limit(1);
      resumeFile = r?.file ?? null;
    }
    const photoFile = profile.profilePhotoFileId ? ((await this.files.find(q, profile.profilePhotoFileId)) ?? null) : null;
    return { profile, educations, experiences, projects, skills: skillRows, resumeFile, photoFile };
  }

  async completionFor(q: Queryable, userId: string): Promise<Completion> {
    const s = await this.settings.get();
    return computeCompletion(await this.loadBundle(q, userId), {
      apply: s.applyCompletionThreshold,
      talentSearch: s.talentSearchCompletionThreshold,
    });
  }

  // ───────────── profile ─────────────

  async getProfile(actor: Actor) {
    const bundle = await this.dbs.read((db) => this.loadBundle(db, actor.userId));
    const s = await this.settings.get();
    const completion = computeCompletion(bundle, { apply: s.applyCompletionThreshold, talentSearch: s.talentSearchCompletionThreshold });
    return { profile: await this.profileView(bundle, completion), version: bundle.profile.version };
  }

  private async profileView(b: ProfileBundle, completion: Completion) {
    const p = b.profile;
    const [user] = await this.dbs.read((db) => db.select({ email: users.email }).from(users).where(eq(users.id, p.userId)).limit(1));
    const [program] = p.programId
      ? await this.dbs.read((db) => db.select().from(programs).where(eq(programs.id, p.programId!)).limit(1))
      : [];
    return {
      userId: p.userId,
      email: user?.email,
      firstName: p.firstName,
      lastName: p.lastName,
      phone: p.phone,
      headline: p.headline,
      bio: p.bio,
      location: p.location,
      dateOfBirth: p.dateOfBirth,
      profilePhotoFileId: p.profilePhotoFileId,
      profileData: p.profileData,
      experienceLevel: p.experienceLevel,
      discoverable: p.discoverable,
      // Read-only learner fields (PRD §3.6).
      learnerType: p.learnerType,
      program: program ? { programId: program.id, code: program.code, name: program.name, status: program.status } : null,
      cohort: p.cohort,
      batchYear: p.batchYear,
      totalExperienceMonths: totalExperienceMonths(b.experiences),
      currentResumeId: p.currentResumeId,
      profileCompletion: completion.percentage,
      completionLabel: completion.label,
      profileComplete: completion.percentage >= 100,
      updatedAt: p.updatedAt,
    };
  }

  async updateProfile(
    actor: Actor,
    expectedVersion: number,
    patch: Partial<Pick<Profile, 'firstName' | 'lastName' | 'phone' | 'headline' | 'bio' | 'location' | 'dateOfBirth' | 'profilePhotoFileId' | 'profileData' | 'experienceLevel' | 'discoverable'>>,
  ) {
    await this.dbs.tx(async (tx) => {
      if (patch.profilePhotoFileId) {
        const file = await this.files.find(tx, patch.profilePhotoFileId);
        if (!file || file.ownerUserId !== actor.userId) throw new AppError('NOT_FOUND', 'File not found');
        if (file.purpose !== 'PROFILE_PHOTO') throw new AppError('FILE_PURPOSE_MISMATCH');
        if (file.status === 'REJECTED') throw new AppError('FILE_REJECTED', file.rejectedReason ?? undefined);
      }
      const [row] = await tx
        .update(studentProfiles)
        .set({ ...patch, version: sql`${studentProfiles.version} + 1` })
        .where(and(eq(studentProfiles.userId, actor.userId), eq(studentProfiles.version, expectedVersion)))
        .returning({ userId: studentProfiles.userId });
      if (!row) throw new AppError('ETAG_MISMATCH');
      if (patch.firstName || patch.lastName) {
        await tx
          .update(users)
          .set({ name: sql`(select first_name || ' ' || last_name from student_profiles where user_id = ${actor.userId})` })
          .where(eq(users.id, actor.userId));
      }
    });
    return this.getProfile(actor);
  }

  async getCompletion(actor: Actor) {
    return this.dbs.read((db) => this.completionFor(db, actor.userId));
  }

  // ───────────── preferences ─────────────

  private async ensurePreferences(userId: string) {
    await this.dbs.tx((tx) => tx.insert(studentPreferences).values({ userId }).onConflictDoNothing());
    const [row] = await this.dbs.read((db) => db.select().from(studentPreferences).where(eq(studentPreferences.userId, userId)).limit(1));
    return row;
  }

  private preferencesView(p: typeof studentPreferences.$inferSelect) {
    const { userId: _u, version: _v, createdAt: _c, ...rest } = p;
    return rest;
  }

  async getPreferences(actor: Actor) {
    const row = await this.ensurePreferences(actor.userId);
    return { preferences: this.preferencesView(row), version: row.version };
  }

  async putPreferences(actor: Actor, expectedVersion: number, body: Omit<typeof studentPreferences.$inferInsert, 'userId' | 'version' | 'createdAt' | 'updatedAt'>) {
    await this.ensurePreferences(actor.userId);
    const [row] = await this.dbs.tx((tx) =>
      tx
        .update(studentPreferences)
        .set({ ...body, version: sql`${studentPreferences.version} + 1` })
        .where(and(eq(studentPreferences.userId, actor.userId), eq(studentPreferences.version, expectedVersion)))
        .returning(),
    );
    if (!row) throw new AppError('ETAG_MISMATCH');
    return { preferences: this.preferencesView(row), version: row.version };
  }

  // ───────────── skills ─────────────

  async getSkills(actor: Actor) {
    const [profile] = await this.dbs.read((db) =>
      db.select({ v: studentProfiles.skillsVersion }).from(studentProfiles).where(eq(studentProfiles.userId, actor.userId)).limit(1),
    );
    if (!profile) throw new AppError('NOT_FOUND', 'Student profile not found');
    const rows = await this.dbs.read((db) =>
      db
        .select({ skillId: skills.id, name: skills.name })
        .from(studentSkills)
        .innerJoin(skills, eq(skills.id, studentSkills.skillId))
        .where(eq(studentSkills.userId, actor.userId))
        .orderBy(asc(skills.name)),
    );
    return { skills: rows, version: profile.v };
  }

  async putSkills(actor: Actor, expectedVersion: number, skillIds: string[]) {
    const ids = [...new Set(skillIds)];
    await this.dbs.tx(async (tx) => {
      const [bumped] = await tx
        .update(studentProfiles)
        .set({ skillsVersion: sql`${studentProfiles.skillsVersion} + 1` })
        .where(and(eq(studentProfiles.userId, actor.userId), eq(studentProfiles.skillsVersion, expectedVersion)))
        .returning({ v: studentProfiles.skillsVersion });
      if (!bumped) throw new AppError('ETAG_MISMATCH');
      if (ids.length) {
        const found = await tx.select({ id: skills.id }).from(skills).where(inArray(skills.id, ids));
        const known = new Set(found.map((f) => f.id));
        const unknown = ids.filter((id) => !known.has(id));
        if (unknown.length) {
          throw AppError.validation(unknown.map((id) => ({ field: `skillIds.${ids.indexOf(id)}`, code: 'UNKNOWN_SKILL', message: `No skill ${id}` })));
        }
      }
      await tx.delete(studentSkills).where(eq(studentSkills.userId, actor.userId));
      if (ids.length) await tx.insert(studentSkills).values(ids.map((skillId) => ({ userId: actor.userId, skillId })));
    });
    return this.getSkills(actor);
  }

  // ───────────── educations, experiences, projects, certifications ─────────────

  private childView(row: Record<string, unknown>) {
    const { userId: _u, ...rest } = row;
    return rest;
  }

  async listChildren(actor: Actor, kind: ChildKind) {
    const t = CHILD_TABLES[kind];
    const rows = await this.dbs.read((db) => db.select().from(t).where(eq(t.userId, actor.userId)).orderBy(desc(t.createdAt)));
    return rows.map((r) => this.childView(r));
  }

  async createChild(actor: Actor, kind: ChildKind, values: Record<string, unknown>) {
    const t = CHILD_TABLES[kind];
    assertDates(kind, values);
    return this.dbs.tx(async (tx) => {
      const [n] = await tx.select({ n: count() }).from(t).where(eq(t.userId, actor.userId));
      if ((n?.n ?? 0) >= MAX_CHILDREN) throw AppError.validation([{ field: '(body)', code: 'TOO_MANY', message: `At most ${MAX_CHILDREN} ${kind}` }]);
      const [row] = await tx
        .insert(t)
        .values({ ...values, userId: actor.userId } as never)
        .returning();
      return this.childView(row);
    });
  }

  async updateChild(actor: Actor, kind: ChildKind, id: string, values: Record<string, unknown>) {
    const t = CHILD_TABLES[kind];
    return this.dbs.tx(async (tx) => {
      const [existing] = await tx.select().from(t).where(and(eq(t.id, id), eq(t.userId, actor.userId))).limit(1);
      if (!existing) throw new AppError('NOT_FOUND');
      if (Object.keys(values).length === 0) return this.childView(existing);
      const merged = { ...existing, ...values } as Record<string, unknown>;
      assertDates(kind, merged);
      const [row] = await tx
        .update(t)
        .set(values as never)
        .where(and(eq(t.id, id), eq(t.userId, actor.userId)))
        .returning();
      return this.childView(row);
    });
  }

  async deleteChild(actor: Actor, kind: ChildKind, id: string): Promise<void> {
    const t = CHILD_TABLES[kind];
    const [row] = await this.dbs.tx((tx) =>
      tx.delete(t).where(and(eq(t.id, id), eq(t.userId, actor.userId))).returning({ id: t.id }),
    );
    if (!row) throw new AppError('NOT_FOUND');
  }

  // ───────────── resumes ─────────────

  async listResumes(actor: Actor) {
    const [profile] = await this.dbs.read((db) =>
      db.select({ current: studentProfiles.currentResumeId }).from(studentProfiles).where(eq(studentProfiles.userId, actor.userId)).limit(1),
    );
    const rows = await this.dbs.read((db) =>
      db
        .select({ r: studentResumes, f: files })
        .from(studentResumes)
        .innerJoin(files, eq(files.id, studentResumes.fileId))
        .where(and(eq(studentResumes.userId, actor.userId), isNull(studentResumes.deletedAt)))
        .orderBy(desc(studentResumes.createdAt)),
    );
    return rows.map(({ r, f }) => ({
      resumeId: r.id,
      label: r.label,
      fileId: f.id,
      filename: f.filename,
      fileStatus: f.status === 'AWAITING_UPLOAD' ? 'PENDING' : f.status,
      virusScanStatus: f.virusScanStatus,
      current: profile?.current === r.id,
      createdAt: r.createdAt,
    }));
  }

  async addResume(actor: Actor, input: { fileId: string; label?: string; makeCurrent?: boolean }) {
    const id = await this.dbs.tx(async (tx) => {
      const file = await this.files.find(tx, input.fileId);
      if (!file || file.ownerUserId !== actor.userId) throw new AppError('NOT_FOUND', 'File not found');
      if (file.purpose !== 'RESUME') throw new AppError('FILE_PURPOSE_MISMATCH', `File was uploaded as ${file.purpose}`);
      if (file.status === 'REJECTED') throw new AppError('FILE_REJECTED', file.rejectedReason ?? undefined);
      const [n] = await tx
        .select({ n: count() })
        .from(studentResumes)
        .where(and(eq(studentResumes.userId, actor.userId), isNull(studentResumes.deletedAt)));
      if ((n?.n ?? 0) >= MAX_RESUMES) {
        throw AppError.validation([{ field: 'fileId', code: 'TOO_MANY', message: `At most ${MAX_RESUMES} resumes; delete one first` }]);
      }
      const [resume] = await tx.insert(studentResumes).values({ userId: actor.userId, fileId: file.id, label: input.label ?? null }).returning();
      const [profile] = await tx.select().from(studentProfiles).where(eq(studentProfiles.userId, actor.userId)).limit(1);
      if (input.makeCurrent || !profile.currentResumeId) {
        await tx
          .update(studentProfiles)
          .set({ currentResumeId: resume.id, version: sql`${studentProfiles.version} + 1` })
          .where(eq(studentProfiles.userId, actor.userId));
      }
      return resume.id;
    });
    return (await this.listResumes(actor)).find((r) => r.resumeId === id)!;
  }

  async setCurrentResume(actor: Actor, resumeId: string) {
    await this.dbs.tx(async (tx) => {
      const [row] = await tx
        .select({ r: studentResumes, f: files })
        .from(studentResumes)
        .innerJoin(files, eq(files.id, studentResumes.fileId))
        .where(and(eq(studentResumes.id, resumeId), eq(studentResumes.userId, actor.userId), isNull(studentResumes.deletedAt)))
        .limit(1);
      if (!row) throw new AppError('NOT_FOUND', 'Resume not found');
      if (row.f.status === 'REJECTED') throw new AppError('FILE_REJECTED', row.f.rejectedReason ?? undefined);
      await tx
        .update(studentProfiles)
        .set({ currentResumeId: resumeId, version: sql`${studentProfiles.version} + 1` })
        .where(eq(studentProfiles.userId, actor.userId));
    });
    return (await this.listResumes(actor)).find((r) => r.resumeId === resumeId)!;
  }

  async deleteResume(actor: Actor, resumeId: string): Promise<void> {
    await this.dbs.tx(async (tx) => {
      const [resume] = await tx
        .select()
        .from(studentResumes)
        .where(and(eq(studentResumes.id, resumeId), eq(studentResumes.userId, actor.userId), isNull(studentResumes.deletedAt)))
        .limit(1);
      if (!resume) throw new AppError('NOT_FOUND', 'Resume not found');
      const [profile] = await tx.select().from(studentProfiles).where(eq(studentProfiles.userId, actor.userId)).limit(1);
      if (profile?.currentResumeId === resumeId) {
        throw new AppError('RESUME_IN_USE', 'This is your current resume. Make another resume current before deleting this one.', {
          reason: 'CURRENT_RESUME',
        });
      }
      // Recruiters review the resume a student applied with, so it stays until those applications close.
      const open = await tx
        .select({ applicationId: applications.id, stage: applications.stage, jobTitle: jobs.title, companyName: companies.name })
        .from(applications)
        .innerJoin(jobs, eq(jobs.id, applications.jobId))
        .innerJoin(companies, eq(companies.id, applications.companyId))
        .where(and(eq(applications.resumeId, resumeId), sql`${applications.stage} not in ('HIRED', 'REJECTED', 'WITHDRAWN')`))
        .orderBy(desc(applications.appliedAt));
      if (open.length) {
        const first = `“${open[0].jobTitle}” at ${open[0].companyName}`;
        const detail =
          open.length === 1
            ? `This isn't your current resume, but your application for ${first} still uses it. You can delete it once that application is closed or withdrawn.`
            : `This isn't your current resume, but ${open.length} of your open applications still use it, including ${first}. You can delete it once those applications are closed or withdrawn.`;
        throw new AppError('RESUME_IN_USE', detail, { reason: 'USED_BY_OPEN_APPLICATIONS', applications: open });
      }
      await tx.update(studentResumes).set({ deletedAt: new Date() }).where(eq(studentResumes.id, resumeId));
    });
  }

  /** P2: text and fields read from one of my resumes; parsed once and cached. */
  async parsedResume(actor: Actor, resumeId: string) {
    await this.flags.require('resume_parsing');
    const [row] = await this.dbs.read((db) =>
      db
        .select({ r: studentResumes, f: files })
        .from(studentResumes)
        .innerJoin(files, eq(files.id, studentResumes.fileId))
        .where(and(eq(studentResumes.id, resumeId), eq(studentResumes.userId, actor.userId), isNull(studentResumes.deletedAt)))
        .limit(1),
    );
    if (!row) throw new AppError('NOT_FOUND', 'Resume not found');
    const [cached] = await this.dbs.read((db) => db.select().from(resumeParses).where(eq(resumeParses.resumeId, resumeId)).limit(1));
    if (cached && cached.status !== 'FAILED') return { resumeId, status: cached.status, parsedAt: cached.parsedAt, ...(cached.parsed ?? {}) };

    if (row.f.status === 'REJECTED') throw new AppError('FILE_REJECTED', row.f.rejectedReason ?? undefined);
    if (row.f.status !== 'READY') throw new AppError('FILE_SCAN_PENDING');
    let status = 'PARSED';
    let parsed: Record<string, unknown> | null = null;
    let text: string | null = null;
    let error: string | null = null;
    try {
      text = await extractText(await this.files.readBytes(row.f), row.f.detectedContentType ?? row.f.declaredContentType);
      const catalog = await this.dbs.read((db) => db.select({ skillId: skills.id, name: skills.name, normalizedName: skills.normalizedName }).from(skills));
      parsed = parseResumeText(text, catalog);
      if (!text.trim()) status = 'NO_TEXT';
    } catch (err) {
      status = 'FAILED';
      error = (err as Error).message.slice(0, 500);
    }
    const now = new Date();
    await this.dbs.tx((tx) =>
      tx
        .insert(resumeParses)
        .values({ resumeId, fileId: row.f.id, status, text, parsed, error, parsedAt: now })
        .onConflictDoUpdate({ target: resumeParses.resumeId, set: { status, text, parsed, error, parsedAt: now } }),
    );
    if (status === 'FAILED') throw new AppError('FILE_REJECTED', 'This resume could not be read');
    return {
      resumeId,
      status,
      parsedAt: now,
      ...(parsed ?? {}),
      ...(status === 'NO_TEXT' ? { note: 'No text found; scanned resumes need OCR, which is not available yet' } : {}),
    };
  }

  // ───────────── skill catalog ─────────────

  async searchSkills(q: { query?: string; limit: number; cursor?: string }) {
    const ks = new Keyset(skills.normalizedName, skills.id, q.cursor, 'asc', 'string');
    const rows = await this.dbs.read((db) =>
      db
        .select({ skillId: skills.id, name: skills.name, normalizedName: skills.normalizedName })
        .from(skills)
        .where(and(ks.where(), q.query ? ilike(skills.normalizedName, `%${normalizeSkillName(q.query)}%`) : undefined))
        .orderBy(...ks.orderBy())
        .limit(q.limit + 1),
    );
    return ks.page(rows, q.limit, (r) => ({ v: r.normalizedName, id: r.skillId })).map(({ skillId, name }) => ({ skillId, name }));
  }

  async createSkill(actor: Actor, name: string) {
    const [row] = await this.dbs.tx((tx) =>
      tx.insert(skills).values({ name: name.trim().replace(/\s+/g, ' '), normalizedName: normalizeSkillName(name), createdBy: actor.userId }).returning(),
    );
    return { skillId: row.id, name: row.name };
  }

  /** P2: rename a skill, or merge it into another (its students and jobs move over). */
  async updateSkill(skillId: string, input: { name?: string; mergeIntoSkillId?: string }) {
    return this.dbs.tx(async (tx) => {
      const [skill] = await tx.select().from(skills).where(eq(skills.id, skillId)).limit(1);
      if (!skill) throw new AppError('NOT_FOUND', 'Skill not found');
      if (input.mergeIntoSkillId) {
        if (input.mergeIntoSkillId === skillId) throw AppError.validation([{ field: 'mergeIntoSkillId', code: 'SAME_SKILL', message: 'Cannot merge into itself' }]);
        const [target] = await tx.select().from(skills).where(eq(skills.id, input.mergeIntoSkillId)).limit(1);
        if (!target) throw new AppError('NOT_FOUND', 'Target skill not found');
        await tx.execute(sql`
          insert into student_skills (user_id, skill_id, created_at)
          select user_id, ${target.id}, created_at from student_skills where skill_id = ${skillId}
          on conflict do nothing`);
        await tx.execute(sql`
          insert into job_skills (job_id, skill_id, mandatory)
          select job_id, ${target.id}, mandatory from job_skills where skill_id = ${skillId}
          on conflict (job_id, skill_id) do update set mandatory = job_skills.mandatory or excluded.mandatory`);
        await tx.delete(studentSkills).where(eq(studentSkills.skillId, skillId));
        await tx.delete(jobSkills).where(eq(jobSkills.skillId, skillId));
        await tx.delete(skills).where(eq(skills.id, skillId));
        return { skillId: target.id, name: target.name, mergedFrom: skillId };
      }
      const [row] = await tx
        .update(skills)
        .set({ name: input.name!.trim(), normalizedName: normalizeSkillName(input.name!) })
        .where(eq(skills.id, skillId))
        .returning();
      return { skillId: row.id, name: row.name };
    });
  }
}

/** Date rules the DB does not check (projects, certifications) and friendlier errors for the rest. */
export function assertDates(kind: ChildKind, v: Record<string, unknown>): void {
  const start = (v.startDate ?? v.issueDate) as string | null | undefined;
  const end = (v.endDate ?? v.expiryDate) as string | null | undefined;
  if (kind === 'experiences') {
    if (v.isCurrent && v.endDate) throw new AppError('INVALID_DATE_RANGE', 'A current role has no end date');
    if (!v.isCurrent && !v.endDate) throw new AppError('INVALID_DATE_RANGE', 'Add an end date or mark the role as current');
  }
  if (start && end && end < start) throw new AppError('INVALID_DATE_RANGE');
}

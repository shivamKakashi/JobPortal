import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, gt, gte, ilike, inArray, isNotNull, or, SQL, sql } from 'drizzle-orm';
import type { Actor } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { Page } from '../../common/http/envelope.interceptor';
import { Keyset } from '../../common/http/paging';
import { CompanyAccessService } from '../../common/security/company-access.service';
import { DbService, Queryable, Tx } from '../../db/db.service';
import {
  applications,
  companies,
  companyDomains,
  employmentType,
  files,
  jobs,
  jobSkills,
  programs,
  salaryPeriod,
  savedJobs,
  skills,
  studentProfiles,
  workMode,
  type JobEligibility,
} from '../../db/schema';
import { OBJECT_STORAGE, ObjectStorage } from '../files/storage';
import { ApplicationSnapshot, computeQualification } from './qualification';

type Job = typeof jobs.$inferSelect;
type StudentProfile = typeof studentProfiles.$inferSelect;

export interface JobInput {
  title: string;
  description: string;
  employmentType: (typeof employmentType.enumValues)[number];
  workMode: (typeof workMode.enumValues)[number];
  locations: string[];
  openings: number;
  salary?: { min?: string | null; max?: string | null; currency?: string; period?: (typeof salaryPeriod.enumValues)[number] | null; visible?: boolean } | null;
  skills: Array<{ skillId: string; mandatory: boolean }>;
  minExperienceMonths: number;
  countInternships: boolean;
  eligibility: Partial<JobEligibility>;
  applicationDeadline: string;
}

export interface JobSearch {
  query?: string;
  skillIds?: string[];
  workMode?: Job['workMode'];
  employmentType?: Job['employmentType'];
  location?: string;
  companyId?: string;
  postedAfter?: string;
  sort: 'recent' | 'deadline';
  limit: number;
  cursor?: string;
}

const LOGO_URL_TTL = 15 * 60;

/** Students only see jobs whose eligibility includes them; empty lists mean open to all (PRD §8.9). */
export function eligibleFor(p: Pick<StudentProfile, 'batchYear' | 'programId' | 'learnerType'>): SQL {
  return sql`(
    (jsonb_array_length(${jobs.eligibility}->'batchYears') = 0 or ${jobs.eligibility}->'batchYears' @> to_jsonb(${p.batchYear ?? null}::int))
    and (jsonb_array_length(${jobs.eligibility}->'programIds') = 0 or ${jobs.eligibility}->'programIds' @> to_jsonb(${p.programId ?? null}::text))
    and (jsonb_array_length(${jobs.eligibility}->'learnerTypes') = 0 or ${jobs.eligibility}->'learnerTypes' @> to_jsonb(${p.learnerType}::text))
  )`;
}

/** A job is open to students when published, before its deadline, and its company is ACTIVE. */
export const openJob = () =>
  and(eq(jobs.status, 'PUBLISHED'), gt(jobs.applicationDeadline, new Date()), eq(companies.status, 'ACTIVE'));

function salaryView(j: Job, forStudent: boolean) {
  if (forStudent && !j.salaryVisible) return null;
  if (j.salaryMin === null && j.salaryMax === null) return null;
  return { min: j.salaryMin, max: j.salaryMax, currency: j.salaryCurrency, period: j.salaryPeriod, visible: j.salaryVisible };
}

@Injectable()
export class JobsService {
  constructor(
    private readonly dbs: DbService,
    private readonly access: CompanyAccessService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  // ───────────── helpers ─────────────

  async studentProfile(q: Queryable, userId: string): Promise<StudentProfile> {
    const [p] = await q.select().from(studentProfiles).where(eq(studentProfiles.userId, userId)).limit(1);
    if (!p) throw new AppError('NOT_FOUND', 'Student profile not found');
    return p;
  }

  async logoUrl(logoFileId: string | null): Promise<string | null> {
    if (!logoFileId) return null;
    const [f] = await this.dbs.read((db) => db.select().from(files).where(eq(files.id, logoFileId)).limit(1));
    if (!f || f.status !== 'READY' || f.deletedAt) return null;
    return this.storage.presignGet(f.storageKey, { filename: f.filename, contentType: f.detectedContentType ?? f.declaredContentType, expiresSeconds: LOGO_URL_TTL });
  }

  private async skillsFor(q: Queryable, jobIds: string[]) {
    if (!jobIds.length) return new Map<string, Array<{ skillId: string; name: string; mandatory: boolean }>>();
    const rows = await q
      .select({ jobId: jobSkills.jobId, skillId: skills.id, name: skills.name, mandatory: jobSkills.mandatory })
      .from(jobSkills)
      .innerJoin(skills, eq(skills.id, jobSkills.skillId))
      .where(inArray(jobSkills.jobId, jobIds))
      .orderBy(asc(skills.name));
    const map = new Map<string, Array<{ skillId: string; name: string; mandatory: boolean }>>();
    for (const r of rows) {
      const list = map.get(r.jobId) ?? [];
      list.push({ skillId: r.skillId, name: r.name, mandatory: r.mandatory });
      map.set(r.jobId, list);
    }
    return map;
  }

  private async companyCards(q: Queryable, companyIds: string[]) {
    if (!companyIds.length) return new Map<string, { id: string; name: string; logoUrl: string | null; domainVerified: boolean }>();
    const rows = await q
      .select({
        id: companies.id,
        name: companies.name,
        logoFileId: companies.logoFileId,
        // Qualified by hand: Drizzle leaves columns unqualified in single-table selects, which would bind to d.id.
        domainVerified: sql<boolean>`exists (select 1 from ${companyDomains} d where d.company_id = "companies"."id" and d.verified_at is not null)`,
      })
      .from(companies)
      .where(inArray(companies.id, [...new Set(companyIds)]));
    const out = new Map();
    for (const r of rows) out.set(r.id, { id: r.id, name: r.name, logoUrl: await this.logoUrl(r.logoFileId), domainVerified: r.domainVerified });
    return out;
  }

  // ───────────── student-facing search (PRD §8.9) ─────────────

  async search(actor: Actor, q: JobSearch) {
    const profile = actor.role === 'STUDENT' ? await this.dbs.read((db) => this.studentProfile(db, actor.userId)) : null;
    const ks =
      q.sort === 'deadline'
        ? new Keyset(jobs.applicationDeadline, jobs.id, q.cursor, 'asc')
        : new Keyset(jobs.publishedAt, jobs.id, q.cursor, 'desc');
    const filters: Array<SQL | undefined> = [
      openJob(),
      ks.where(),
      profile ? eligibleFor(profile) : undefined,
      q.query
        ? or(
            ilike(jobs.title, `%${q.query}%`),
            ilike(companies.name, `%${q.query}%`),
            sql`exists (select 1 from ${jobSkills} js join ${skills} s on s.id = js.skill_id where js.job_id = ${jobs.id} and s.name ilike ${`%${q.query}%`})`,
          )
        : undefined,
      q.skillIds?.length
        ? sql`exists (select 1 from ${jobSkills} js where js.job_id = ${jobs.id} and js.skill_id in ${q.skillIds})`
        : undefined,
      q.workMode ? eq(jobs.workMode, q.workMode) : undefined,
      q.employmentType ? eq(jobs.employmentType, q.employmentType) : undefined,
      q.location ? sql`exists (select 1 from unnest(${jobs.locations}) l where l ilike ${`%${q.location}%`})` : undefined,
      q.companyId ? eq(jobs.companyId, q.companyId) : undefined,
      q.postedAfter ? gte(jobs.publishedAt, new Date(q.postedAfter)) : undefined,
    ];
    const rows = await this.dbs.read((db) =>
      db
        .select({
          job: jobs,
          saved: sql<boolean>`exists (select 1 from ${savedJobs} sj where sj.job_id = ${jobs.id} and sj.user_id = ${actor.userId})`,
          applied: sql<boolean>`exists (select 1 from ${applications} a where a.job_id = ${jobs.id} and a.student_user_id = ${actor.userId} and a.stage not in ('WITHDRAWN'))`,
        })
        .from(jobs)
        .innerJoin(companies, eq(companies.id, jobs.companyId))
        .where(and(...filters))
        .orderBy(...ks.orderBy())
        .limit(q.limit + 1),
    );
    const page = ks.page(rows, q.limit, (r) => ({ v: q.sort === 'deadline' ? r.job.applicationDeadline : r.job.publishedAt, id: r.job.id }));
    const cards = await this.dbs.read((db) => this.companyCards(db, page.items.map((r) => r.job.companyId)));
    return page.map(({ job, saved, applied }) => ({
      id: job.id,
      title: job.title,
      company: cards.get(job.companyId),
      workMode: job.workMode,
      employmentType: job.employmentType,
      locations: job.locations,
      salary: salaryView(job, true),
      applicationDeadline: job.applicationDeadline,
      publishedAt: job.publishedAt,
      saved,
      applied,
    }));
  }

  /** One job as a student (or any signed-in user) sees it. Hidden jobs are 404 JOB_NOT_FOUND. */
  async getForViewer(actor: Actor, jobId: string) {
    const row = await this.visibleJob(this.dbs.db, actor, jobId);
    const skillMap = await this.dbs.read((db) => this.skillsFor(db, [jobId]));
    const cards = await this.dbs.read((db) => this.companyCards(db, [row.job.companyId]));
    const [app] = await this.dbs.read((db) =>
      db
        .select({ id: applications.id, stage: applications.stage })
        .from(applications)
        .where(and(eq(applications.jobId, jobId), eq(applications.studentUserId, actor.userId)))
        .orderBy(sql`${applications.appliedAt} desc`)
        .limit(1),
    );
    const [saved] = await this.dbs.read((db) =>
      db.select({ j: savedJobs.jobId }).from(savedJobs).where(and(eq(savedJobs.jobId, jobId), eq(savedJobs.userId, actor.userId))).limit(1),
    );
    const j = row.job;
    return {
      id: j.id,
      title: j.title,
      description: j.description,
      company: cards.get(j.companyId),
      employmentType: j.employmentType,
      workMode: j.workMode,
      locations: j.locations,
      openings: j.openings,
      salary: salaryView(j, true),
      skills: skillMap.get(j.id) ?? [],
      minExperienceMonths: j.minExperienceMonths,
      applicationDeadline: j.applicationDeadline,
      publishedAt: j.publishedAt,
      saved: !!saved,
      applied: !!app && app.stage !== 'WITHDRAWN',
      application: app ? { applicationId: app.id, stage: app.stage } : null,
    };
  }

  /** Visible = open job + (for students) eligible. Used by detail, apply and saving. */
  async visibleJob(q: Queryable, actor: Actor, jobId: string, opts: { allowClosed?: boolean } = {}) {
    const profile = actor.role === 'STUDENT' ? await this.studentProfile(q, actor.userId) : null;
    const [row] = await q
      .select({ job: jobs, companyStatus: companies.status, companyName: companies.name })
      .from(jobs)
      .innerJoin(companies, eq(companies.id, jobs.companyId))
      .where(
        and(
          eq(jobs.id, jobId),
          opts.allowClosed ? isNotNull(jobs.publishedAt) : openJob(),
          profile ? eligibleFor(profile) : undefined,
        ),
      )
      .limit(1);
    if (!row) throw new AppError('JOB_NOT_FOUND');
    return row;
  }

  // ───────────── company side ─────────────

  private async validateInput(q: Queryable, input: Partial<JobInput>) {
    if (input.skills?.length) {
      const ids = [...new Set(input.skills.map((s) => s.skillId))];
      const found = await q.select({ id: skills.id }).from(skills).where(inArray(skills.id, ids));
      if (found.length !== ids.length) throw AppError.validation([{ field: 'skills', code: 'UNKNOWN_SKILL', message: 'One or more skills do not exist' }]);
      if (ids.length !== input.skills.length) throw AppError.validation([{ field: 'skills', code: 'DUPLICATE_SKILL', message: 'A skill is listed twice' }]);
    }
    if (input.eligibility?.programIds?.length) {
      const found = await q.select({ id: programs.id }).from(programs).where(inArray(programs.id, input.eligibility.programIds));
      if (found.length !== new Set(input.eligibility.programIds).size) {
        throw AppError.validation([{ field: 'eligibility.programIds', code: 'UNKNOWN_PROGRAM', message: 'One or more programs do not exist' }]);
      }
    }
    const min = input.salary?.min ? Number(input.salary.min) : null;
    const max = input.salary?.max ? Number(input.salary.max) : null;
    if (min !== null && max !== null && max < min) throw AppError.validation([{ field: 'salary.max', code: 'RANGE', message: 'max must be ≥ min' }]);
  }

  private columns(input: Partial<JobInput>) {
    const out: Partial<typeof jobs.$inferInsert> = {};
    for (const k of ['title', 'description', 'employmentType', 'workMode', 'locations', 'openings', 'minExperienceMonths', 'countInternships'] as const) {
      if (input[k] !== undefined) (out as Record<string, unknown>)[k] = input[k];
    }
    if (input.applicationDeadline !== undefined) out.applicationDeadline = new Date(input.applicationDeadline);
    if (input.eligibility !== undefined) {
      out.eligibility = {
        batchYears: input.eligibility.batchYears ?? [],
        programIds: input.eligibility.programIds ?? [],
        learnerTypes: input.eligibility.learnerTypes ?? [],
      };
    }
    if (input.salary !== undefined) {
      const s = input.salary;
      Object.assign(out, {
        salaryMin: s?.min ?? null,
        salaryMax: s?.max ?? null,
        salaryCurrency: s?.currency ?? 'INR',
        salaryPeriod: s?.period ?? null,
        salaryVisible: s?.visible ?? true,
      });
    }
    return out;
  }

  private async companyJob(q: Queryable, companyId: string, jobId: string, lock = false): Promise<Job> {
    const query = q.select().from(jobs).where(and(eq(jobs.id, jobId), eq(jobs.companyId, companyId))).limit(1);
    const [job] = lock ? await query.for('update') : await query;
    if (!job) throw new AppError('JOB_NOT_FOUND');
    return job;
  }

  async companyJobView(q: Queryable, job: Job) {
    const skillMap = await this.skillsFor(q, [job.id]);
    const [counts] = await q
      .select({
        total: sql<number>`count(*)::int`,
        open: sql<number>`count(*) filter (where ${applications.stage} not in ('HIRED','REJECTED','WITHDRAWN'))::int`,
        new: sql<number>`count(*) filter (where ${applications.stage} = 'APPLIED')::int`,
      })
      .from(applications)
      .where(eq(applications.jobId, job.id));
    return {
      id: job.id,
      companyId: job.companyId,
      title: job.title,
      description: job.description,
      employmentType: job.employmentType,
      workMode: job.workMode,
      locations: job.locations,
      openings: job.openings,
      salary: salaryView(job, false),
      skills: skillMap.get(job.id) ?? [],
      minExperienceMonths: job.minExperienceMonths,
      countInternships: job.countInternships,
      eligibility: job.eligibility,
      applicationDeadline: job.applicationDeadline,
      status: job.status,
      publishedAt: job.publishedAt,
      closedAt: job.closedAt,
      closedReason: job.closedReason,
      createdBy: job.createdBy,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
      applicationCounts: counts ?? { total: 0, open: 0, new: 0 },
    };
  }

  async create(actor: Actor, companyId: string, input: JobInput) {
    return this.dbs.tx(async (tx) => {
      const { company } = await this.access.resolve(tx, actor, companyId);
      if (company.status === 'SUSPENDED' || company.status === 'REJECTED') throw new AppError('COMPANY_NOT_ACTIVE');
      await this.validateInput(tx, input);
      const [job] = await tx
        .insert(jobs)
        .values({ ...(this.columns(input) as typeof jobs.$inferInsert), companyId, createdBy: actor.userId })
        .returning();
      if (input.skills.length) await tx.insert(jobSkills).values(input.skills.map((s) => ({ jobId: job.id, ...s })));
      return { job: await this.companyJobView(tx, job), version: job.version };
    });
  }

  async listForCompany(actor: Actor, companyId: string, q: { status?: Job['status']; limit: number; cursor?: string }) {
    return this.dbs.read(async (db) => {
      await this.access.resolve(db, actor, companyId, { staffRead: true });
      const ks = new Keyset(jobs.createdAt, jobs.id, q.cursor);
      const rows = await db
        .select()
        .from(jobs)
        .where(and(eq(jobs.companyId, companyId), q.status ? eq(jobs.status, q.status) : undefined, ks.where()))
        .orderBy(...ks.orderBy())
        .limit(q.limit + 1);
      const page = ks.page(rows, q.limit, (r) => ({ v: r.createdAt, id: r.id }));
      const views = [];
      for (const j of page.items) views.push(await this.companyJobView(db, j));
      return new Page(views, page.nextCursor);
    });
  }

  async getForCompany(actor: Actor, companyId: string, jobId: string) {
    return this.dbs.read(async (db) => {
      await this.access.resolve(db, actor, companyId, { staffRead: true });
      const job = await this.companyJob(db, companyId, jobId);
      return { job: await this.companyJobView(db, job), version: job.version };
    });
  }

  async update(actor: Actor, companyId: string, jobId: string, expectedVersion: number, input: Partial<JobInput>) {
    return this.dbs.tx(async (tx) => {
      await this.access.resolve(tx, actor, companyId);
      const job = await this.companyJob(tx, companyId, jobId, true);
      if (job.version !== expectedVersion) throw new AppError('ETAG_MISMATCH');
      if (job.status === 'CLOSED') throw new AppError('INVALID_TRANSITION', 'Closed jobs cannot be edited');
      if (job.status === 'PUBLISHED' && input.applicationDeadline && new Date(input.applicationDeadline) <= new Date()) {
        throw AppError.validation([{ field: 'applicationDeadline', code: 'IN_PAST', message: 'A published job needs a future deadline' }]);
      }
      if (job.status === 'PUBLISHED' && input.skills && input.skills.length === 0) {
        throw AppError.validation([{ field: 'skills', code: 'REQUIRED', message: 'A published job needs at least 1 skill' }]);
      }
      await this.validateInput(tx, input);
      const [row] = await tx
        .update(jobs)
        .set({ ...this.columns(input), version: sql`${jobs.version} + 1` })
        .where(eq(jobs.id, jobId))
        .returning();
      if (input.skills) {
        await tx.delete(jobSkills).where(eq(jobSkills.jobId, jobId));
        if (input.skills.length) await tx.insert(jobSkills).values(input.skills.map((s) => ({ jobId, ...s })));
      }
      const requirementsChanged = input.skills !== undefined || input.minExperienceMonths !== undefined || input.countInternships !== undefined;
      if (requirementsChanged) await this.requalify(tx, row);
      return { job: await this.companyJobView(tx, row), version: row.version };
    });
  }

  /** PRD §5.2: requirement changes rerun the label for the job's open applications. */
  async requalify(tx: Tx, job: Job): Promise<void> {
    const reqSkills = (await this.skillsFor(tx, [job.id])).get(job.id) ?? [];
    const open = await tx
      .select({ id: applications.id, snapshot: applications.snapshot })
      .from(applications)
      .where(and(eq(applications.jobId, job.id), sql`${applications.stage} not in ('HIRED','REJECTED','WITHDRAWN')`));
    for (const a of open) {
      const q = computeQualification(a.snapshot as unknown as ApplicationSnapshot, {
        skills: reqSkills,
        minExperienceMonths: job.minExperienceMonths,
        countInternships: job.countInternships,
      });
      await tx
        .update(applications)
        .set({ qualificationStatus: q.status, qualificationReasons: q.reasons, qualificationComputedAt: new Date() })
        .where(eq(applications.id, a.id));
    }
  }

  async publish(actor: Actor, companyId: string, jobId: string) {
    return this.dbs.tx(async (tx) => {
      const { company } = await this.access.resolve(tx, actor, companyId);
      if (company.status !== 'ACTIVE') throw new AppError('COMPANY_NOT_ACTIVE');
      const job = await this.companyJob(tx, companyId, jobId, true);
      if (job.status !== 'DRAFT') throw new AppError('INVALID_TRANSITION', `Job is ${job.status}`);
      const errors = [];
      if (job.applicationDeadline <= new Date()) errors.push({ field: 'applicationDeadline', code: 'IN_PAST', message: 'Set a future deadline before publishing' });
      const [n] = await tx.select({ n: sql<number>`count(*)::int` }).from(jobSkills).where(eq(jobSkills.jobId, jobId));
      if (!n?.n) errors.push({ field: 'skills', code: 'REQUIRED', message: 'Add at least 1 skill before publishing' });
      if (errors.length) throw AppError.validation(errors, 'Job is not ready to publish');
      const [row] = await tx
        .update(jobs)
        .set({ status: 'PUBLISHED', version: sql`${jobs.version} + 1` })
        .where(eq(jobs.id, jobId))
        .returning();
      return { job: await this.companyJobView(tx, row), version: row.version };
    });
  }

  async close(actor: Actor, companyId: string, jobId: string, reason?: string) {
    return this.dbs.tx(async (tx) => {
      await this.access.resolve(tx, actor, companyId);
      const job = await this.companyJob(tx, companyId, jobId, true);
      if (job.status !== 'PUBLISHED') throw new AppError('INVALID_TRANSITION', `Job is ${job.status}`);
      const [row] = await tx
        .update(jobs)
        .set({ status: 'CLOSED', closedReason: reason ?? 'CLOSED_BY_COMPANY', version: sql`${jobs.version} + 1` })
        .where(eq(jobs.id, jobId))
        .returning();
      return { job: await this.companyJobView(tx, row), version: row.version };
    });
  }

  /** P1: only drafts can be deleted. */
  async remove(actor: Actor, companyId: string, jobId: string): Promise<void> {
    await this.dbs.tx(async (tx) => {
      await this.access.resolve(tx, actor, companyId);
      const job = await this.companyJob(tx, companyId, jobId, true);
      if (job.status !== 'DRAFT') throw new AppError('INVALID_TRANSITION', 'Only draft jobs can be deleted; close a published job instead');
      await tx.delete(jobs).where(eq(jobs.id, jobId));
    });
  }

  /** P2: duplicate any job as a new draft. */
  async copy(actor: Actor, companyId: string, jobId: string) {
    return this.dbs.tx(async (tx) => {
      const { company } = await this.access.resolve(tx, actor, companyId);
      if (company.status === 'SUSPENDED' || company.status === 'REJECTED') throw new AppError('COMPANY_NOT_ACTIVE');
      const src = await this.companyJob(tx, companyId, jobId);
      const { id: _id, status: _s, publishedAt: _p, closedAt: _c, closedReason: _r, version: _v, createdAt: _ca, updatedAt: _ua, createdBy: _cb, ...copy } = src;
      const [job] = await tx
        .insert(jobs)
        .values({ ...copy, title: `${src.title} (copy)`.slice(0, 200), createdBy: actor.userId })
        .returning();
      await tx.execute(sql`insert into job_skills (job_id, skill_id, mandatory) select ${job.id}, skill_id, mandatory from job_skills where job_id = ${jobId}`);
      return { job: await this.companyJobView(tx, job), version: job.version };
    });
  }

  // ───────────── saved jobs ─────────────

  async listSaved(actor: Actor) {
    const rows = await this.dbs.read((db) =>
      db
        .select({ job: jobs, companyStatus: companies.status, savedAt: savedJobs.createdAt })
        .from(savedJobs)
        .innerJoin(jobs, eq(jobs.id, savedJobs.jobId))
        .innerJoin(companies, eq(companies.id, jobs.companyId))
        .where(eq(savedJobs.userId, actor.userId))
        .orderBy(sql`${savedJobs.createdAt} desc`),
    );
    const cards = await this.dbs.read((db) => this.companyCards(db, rows.map((r) => r.job.companyId)));
    const now = new Date();
    return rows.map(({ job, companyStatus, savedAt }) => ({
      id: job.id,
      title: job.title,
      company: cards.get(job.companyId),
      workMode: job.workMode,
      employmentType: job.employmentType,
      locations: job.locations,
      salary: salaryView(job, true),
      applicationDeadline: job.applicationDeadline,
      open: job.status === 'PUBLISHED' && job.applicationDeadline > now && companyStatus === 'ACTIVE',
      savedAt,
    }));
  }

  async save(actor: Actor, jobId: string): Promise<void> {
    await this.dbs.tx(async (tx) => {
      await this.visibleJob(tx, actor, jobId);
      await tx.insert(savedJobs).values({ userId: actor.userId, jobId }).onConflictDoNothing();
    });
  }

  async unsave(actor: Actor, jobId: string): Promise<void> {
    await this.dbs.tx((tx) => tx.delete(savedJobs).where(and(eq(savedJobs.userId, actor.userId), eq(savedJobs.jobId, jobId))));
  }
}

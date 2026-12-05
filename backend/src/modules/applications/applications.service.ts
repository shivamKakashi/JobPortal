import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, ilike, inArray, isNull, or, SQL, sql } from 'drizzle-orm';
import type { Actor } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { Page } from '../../common/http/envelope.interceptor';
import { Keyset, offsetFromCursor, offsetPage } from '../../common/http/paging';
import { CompanyAccessService } from '../../common/security/company-access.service';
import { addDays } from '../../common/security/tokens';
import { DbService, Queryable, Tx } from '../../db/db.service';
import {
  applicationNotes,
  applications,
  applicationStage,
  applicationStageHistory,
  companies,
  files,
  jobs,
  jobSkills,
  programs,
  reapplyGrants,
  rejectionReason,
  resumeParses,
  skills,
  studentCertifications,
  studentProfiles,
  studentResumes,
  users,
  withdrawalReason,
} from '../../db/schema';
import { memberIds } from '../companies/company-helpers';
import { OBJECT_STORAGE, ObjectStorage } from '../files/storage';
import { assertServable } from '../files/files.service';
import { JobsService } from '../jobs/jobs.service';
import { ApplicationSnapshot, computeQualification } from '../jobs/qualification';
import { NotificationsService } from '../notifications/notifications.service';
import { FeatureFlagsService } from '../settings/feature-flags.service';
import { PlatformSettingsService } from '../settings/platform-settings.service';
import { totalExperienceMonths } from '../students/profile-metrics';
import { StudentProfileService } from '../students/student-profile.service';
import { matchScore } from './match-score';

type Application = typeof applications.$inferSelect;
type Stage = (typeof applicationStage.enumValues)[number];
type RejectReason = (typeof rejectionReason.enumValues)[number];
type WithdrawReason = (typeof withdrawalReason.enumValues)[number];

const TERMINAL: Stage[] = ['HIRED', 'REJECTED', 'WITHDRAWN'];
const STAGE_RANK: Record<string, number> = { APPLIED: 1, UNDER_REVIEW: 2, SHORTLISTED: 3, INTERVIEW: 4, OFFERED: 5, HIRED: 6 };
const GRANT_DAYS = 14;
const PHOTO_URL_TTL = 15 * 60;

const STAGE_LABEL: Record<Stage, string> = {
  APPLIED: 'Applied',
  UNDER_REVIEW: 'Under review',
  SHORTLISTED: 'Shortlisted',
  INTERVIEW: 'Interview',
  OFFERED: 'Offered',
  HIRED: 'Hired',
  REJECTED: 'Not selected',
  WITHDRAWN: 'Withdrawn',
};

export interface TransitionInput {
  toStage: Stage;
  reasonCode?: RejectReason;
  messageToCandidate?: string;
  notify: boolean;
}

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly dbs: DbService,
    private readonly access: CompanyAccessService,
    private readonly settings: PlatformSettingsService,
    private readonly flags: FeatureFlagsService,
    private readonly profiles: StudentProfileService,
    private readonly jobsService: JobsService,
    private readonly notifications: NotificationsService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  // ───────────── applying (PRD §5.1, §8.10) ─────────────

  async apply(actor: Actor, jobId: string, input: { resumeId?: string; coverLetter?: string }) {
    const s = await this.settings.get();
    const result = await this.dbs.tx(async (tx) => {
      // 1. The job: hidden or ineligible → 404; closed → 409; past deadline → 422.
      const profile = await this.jobsService.studentProfile(tx, actor.userId);
      const [row] = await tx
        .select({ job: jobs, companyStatus: companies.status })
        .from(jobs)
        .innerJoin(companies, eq(companies.id, jobs.companyId))
        .where(and(eq(jobs.id, jobId), sql`${jobs.publishedAt} is not null`))
        .limit(1);
      if (!row) throw new AppError('JOB_NOT_FOUND');
      await this.jobsService.visibleJob(tx, actor, jobId, { allowClosed: true });
      const job = row.job;
      const deadlinePassed = job.applicationDeadline <= new Date() || job.closedReason === 'DEADLINE_PASSED';
      if (deadlinePassed) throw new AppError('JOB_DEADLINE_PASSED');
      if (job.status !== 'PUBLISHED' || row.companyStatus !== 'ACTIVE') throw new AppError('JOB_NOT_OPEN');

      // 2. Daily cap from platform settings.
      const [today] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(applications)
        .where(and(eq(applications.studentUserId, actor.userId), gt(applications.appliedAt, new Date(Date.now() - 86_400_000))));
      if ((today?.n ?? 0) >= s.maxApplicationsPerStudentPerDay) {
        throw new AppError('RATE_LIMIT_EXCEEDED', `At most ${s.maxApplicationsPerStudentPerDay} applications per day`);
      }

      // 3. Profile score and a clean resume.
      const bundle = await this.profiles.loadBundle(tx, actor.userId);
      const completion = await this.profiles.completionFor(tx, actor.userId);
      const resumeId = input.resumeId ?? profile.currentResumeId;
      if (completion.percentage < s.applyCompletionThreshold || !resumeId) {
        const missingSections = completion.sections.filter((x) => !x.complete).map((x) => x.key);
        if (!resumeId && !missingSections.includes('resume')) missingSections.push('resume');
        throw new AppError('PROFILE_INCOMPLETE', `Complete your profile to at least ${s.applyCompletionThreshold}% and add a resume`, {
          missingSections,
          percentage: completion.percentage,
          threshold: s.applyCompletionThreshold,
        });
      }
      const [resume] = await tx
        .select({ r: studentResumes, f: files })
        .from(studentResumes)
        .innerJoin(files, eq(files.id, studentResumes.fileId))
        .where(and(eq(studentResumes.id, resumeId), eq(studentResumes.userId, actor.userId), isNull(studentResumes.deletedAt)))
        .limit(1);
      if (!resume) throw new AppError('NOT_FOUND', 'Resume not found');
      assertServable(resume.f);

      // 4. One open application per job, and the reapply rule.
      const [last] = await tx
        .select()
        .from(applications)
        .where(and(eq(applications.jobId, jobId), eq(applications.studentUserId, actor.userId)))
        .orderBy(desc(applications.appliedAt))
        .limit(1);
      let grantId: string | null = null;
      if (last && !TERMINAL.includes(last.stage)) throw new AppError('APPLICATION_ALREADY_EXISTS');
      if (last) {
        const [grant] = await tx
          .select()
          .from(reapplyGrants)
          .where(
            and(
              eq(reapplyGrants.studentUserId, actor.userId),
              eq(reapplyGrants.jobId, jobId),
              isNull(reapplyGrants.usedAt),
              gt(reapplyGrants.expiresAt, new Date()),
            ),
          )
          .orderBy(desc(reapplyGrants.createdAt))
          .limit(1);
        if (grant) grantId = grant.id;
        else if (last.stage !== 'WITHDRAWN') throw new AppError('APPLICATION_ALREADY_EXISTS');
        else {
          const availableFrom = addDays(last.closedAt ?? last.updatedAt, s.reapplyCooldownDays);
          if (availableFrom > new Date()) {
            throw new AppError('REAPPLY_COOLDOWN', undefined, { availableFrom: availableFrom.toISOString() });
          }
        }
      }

      // 5. Snapshot + qualification label.
      const [program] = profile.programId ? await tx.select().from(programs).where(eq(programs.id, profile.programId)).limit(1) : [];
      const certifications = await tx.select().from(studentCertifications).where(eq(studentCertifications.userId, actor.userId));
      const strip = <T extends Record<string, unknown>>(r: T) => {
        const { userId: _u, createdAt: _c, updatedAt: _up, ...rest } = r;
        return rest;
      };
      const snapshot: ApplicationSnapshot = {
        firstName: profile.firstName,
        lastName: profile.lastName,
        headline: profile.headline,
        bio: profile.bio,
        location: profile.location,
        learnerType: profile.learnerType,
        program: program ? { programId: program.id, code: program.code, name: program.name } : null,
        cohort: profile.cohort,
        batchYear: profile.batchYear,
        experienceLevel: profile.experienceLevel,
        totalExperienceMonths: totalExperienceMonths(bundle.experiences),
        profileData: profile.profileData,
        skills: bundle.skills,
        educations: bundle.educations.map(strip),
        experiences: bundle.experiences.map(strip) as ApplicationSnapshot['experiences'],
        projects: bundle.projects.map(strip),
        certifications: certifications.map(strip),
      };
      const reqSkills = await this.jobSkillList(tx, jobId);
      const q = computeQualification(snapshot, { skills: reqSkills, minExperienceMonths: job.minExperienceMonths, countInternships: job.countInternships });

      const [app] = await tx
        .insert(applications)
        .values({
          jobId,
          companyId: job.companyId,
          studentUserId: actor.userId,
          resumeId: resume.r.id,
          resumeFileId: resume.f.id,
          coverLetter: input.coverLetter ?? null,
          snapshot: snapshot as unknown as Record<string, unknown>,
          qualificationStatus: q.status,
          qualificationReasons: q.reasons,
          reapplyGrantId: grantId,
        })
        .returning();
      if (grantId) await tx.update(reapplyGrants).set({ usedAt: new Date() }).where(eq(reapplyGrants.id, grantId));
      await tx.insert(applicationStageHistory).values({ applicationId: app.id, fromStage: null, toStage: 'APPLIED', actorUserId: actor.userId });

      await this.notifications.notify(tx, {
        userIds: [actor.userId],
        type: 'APPLICATION_SUBMITTED',
        title: `Application sent: ${job.title}`,
        body: 'Your application was submitted. You can track its progress in My applications.',
        data: { applicationId: app.id, jobId },
        link: `/applications/${app.id}`,
      });
      await this.notifications.notify(tx, {
        userIds: await memberIds(tx, job.companyId),
        type: 'APPLICATION_RECEIVED',
        title: `New applicant for ${job.title}`,
        body: `${profile.firstName} ${profile.lastName} applied.`,
        data: { applicationId: app.id, jobId },
        link: `/company/${job.companyId}/applications/${app.id}`,
      });
      return { app, job, snapshot, reqSkills };
    });

    // P2: score in the background of the request when switched on; never blocks applying.
    if (await this.flags.isEnabled('ai_match_score')) await this.scoreApplication(result.app.id).catch(() => undefined);
    return this.studentView(result.app, { title: result.job.title, companyId: result.job.companyId });
  }

  private async jobSkillList(q: Queryable, jobId: string) {
    return q
      .select({ skillId: skills.id, name: skills.name, mandatory: jobSkills.mandatory })
      .from(jobSkills)
      .innerJoin(skills, eq(skills.id, jobSkills.skillId))
      .where(eq(jobSkills.jobId, jobId))
      .orderBy(asc(skills.name));
  }

  // ───────────── student views ─────────────

  private studentView(a: Application, job: { title: string; companyId: string; companyName?: string }) {
    return {
      id: a.id,
      jobId: a.jobId,
      job: { id: a.jobId, title: job.title, companyId: job.companyId, companyName: job.companyName ?? null },
      stage: a.stage,
      stageLabel: STAGE_LABEL[a.stage],
      resumeId: a.resumeId,
      coverLetter: a.coverLetter,
      withdrawalReason: a.withdrawalReason,
      appliedAt: a.appliedAt,
      updatedAt: a.updatedAt,
      closedAt: a.closedAt,
    };
  }

  async listMine(actor: Actor, q: { stage?: Stage; limit: number; cursor?: string }) {
    const ks = new Keyset(applications.appliedAt, applications.id, q.cursor);
    const rows = await this.dbs.read((db) =>
      db
        .select({ a: applications, title: jobs.title, companyName: companies.name })
        .from(applications)
        .innerJoin(jobs, eq(jobs.id, applications.jobId))
        .innerJoin(companies, eq(companies.id, applications.companyId))
        .where(and(eq(applications.studentUserId, actor.userId), q.stage ? eq(applications.stage, q.stage) : undefined, ks.where()))
        .orderBy(...ks.orderBy())
        .limit(q.limit + 1),
    );
    return ks
      .page(rows, q.limit, (r) => ({ v: r.a.appliedAt, id: r.a.id }))
      .map((r) => this.studentView(r.a, { title: r.title, companyId: r.a.companyId, companyName: r.companyName }));
  }

  async getMine(actor: Actor, applicationId: string) {
    const [row] = await this.dbs.read((db) =>
      db
        .select({ a: applications, title: jobs.title, companyName: companies.name })
        .from(applications)
        .innerJoin(jobs, eq(jobs.id, applications.jobId))
        .innerJoin(companies, eq(companies.id, applications.companyId))
        .where(and(eq(applications.id, applicationId), eq(applications.studentUserId, actor.userId)))
        .limit(1),
    );
    if (!row) throw new AppError('APPLICATION_NOT_FOUND');
    const history = await this.dbs.read((db) =>
      db
        .select()
        .from(applicationStageHistory)
        .where(eq(applicationStageHistory.applicationId, applicationId))
        .orderBy(asc(applicationStageHistory.createdAt)),
    );
    return {
      ...this.studentView(row.a, { title: row.title, companyId: row.a.companyId, companyName: row.companyName }),
      // The reject reason code is never shown to the student; the message is (PRD §8.11).
      history: history.map((h) => ({ from: h.fromStage, to: h.toStage, at: h.createdAt, message: h.messageToCandidate })),
    };
  }

  async withdraw(actor: Actor, applicationId: string, input: { reason: WithdrawReason; note?: string }) {
    return this.dbs.tx(async (tx) => {
      const [app] = await tx
        .select()
        .from(applications)
        .where(and(eq(applications.id, applicationId), eq(applications.studentUserId, actor.userId)))
        .for('update')
        .limit(1);
      if (!app) throw new AppError('APPLICATION_NOT_FOUND');
      if (TERMINAL.includes(app.stage)) throw new AppError('INVALID_TRANSITION', `Application is ${app.stage}`);
      const reason: WithdrawReason = app.stage === 'OFFERED' ? 'OFFER_DECLINED' : input.reason;
      const [row] = await tx
        .update(applications)
        .set({ stage: 'WITHDRAWN', withdrawalReason: reason, withdrawalNote: input.note ?? null, version: sql`${applications.version} + 1` })
        .where(eq(applications.id, applicationId))
        .returning();
      await tx.insert(applicationStageHistory).values({ applicationId, fromStage: app.stage, toStage: 'WITHDRAWN', actorUserId: actor.userId, reasonCode: reason });
      const [job] = await tx.select({ title: jobs.title }).from(jobs).where(eq(jobs.id, app.jobId)).limit(1);
      const snap = app.snapshot as unknown as ApplicationSnapshot;
      await this.notifications.notify(tx, {
        userIds: await memberIds(tx, app.companyId),
        type: 'APPLICATION_WITHDRAWN',
        title: `Application withdrawn: ${job?.title}`,
        body: `${snap.firstName} ${snap.lastName} withdrew (${reason.replace(/_/g, ' ').toLowerCase()}).`,
        data: { applicationId, jobId: app.jobId },
        link: `/company/${app.companyId}/applications/${applicationId}`,
      });
      return this.studentView(row, { title: job?.title ?? '', companyId: app.companyId });
    });
  }

  // ───────────── recruiter pipeline (PRD §8.11) ─────────────

  private async photoUrl(fileId: string | null | undefined): Promise<string | null> {
    if (!fileId) return null;
    const [f] = await this.dbs.read((db) => db.select().from(files).where(eq(files.id, fileId)).limit(1));
    if (!f || f.status !== 'READY' || f.deletedAt) return null;
    return this.storage.presignGet(f.storageKey, { filename: f.filename, contentType: f.detectedContentType ?? f.declaredContentType, expiresSeconds: PHOTO_URL_TTL });
  }

  async listForJob(
    actor: Actor,
    companyId: string,
    jobId: string,
    q: {
      stage?: Stage[];
      qualification?: 'QUALIFIED' | 'NOT_QUALIFIED';
      query?: string;
      learnerType?: 'ENROLLED' | 'PLACEMENT_SUPPORT';
      batchYear?: number;
      sort: 'appliedAt' | 'qualification' | 'matchScore';
      limit: number;
      cursor?: string;
    },
  ) {
    await this.dbs.read((db) => this.access.resolve(db, actor, companyId, { staffRead: true }));
    const [job] = await this.dbs.read((db) => db.select().from(jobs).where(and(eq(jobs.id, jobId), eq(jobs.companyId, companyId))).limit(1));
    if (!job) throw new AppError('JOB_NOT_FOUND');
    if (q.sort === 'matchScore') {
      await this.flags.require('ai_match_score');
      await this.scoreMissing(jobId);
    }

    const filters: Array<SQL | undefined> = [
      eq(applications.jobId, jobId),
      q.stage?.length ? inArray(applications.stage, q.stage) : undefined,
      q.qualification ? eq(applications.qualificationStatus, q.qualification) : undefined,
      q.learnerType ? sql`${applications.snapshot}->>'learnerType' = ${q.learnerType}` : undefined,
      q.batchYear !== undefined ? sql`(${applications.snapshot}->>'batchYear')::int = ${q.batchYear}` : undefined,
      q.query
        ? or(
            sql`(${applications.snapshot}->>'firstName') || ' ' || (${applications.snapshot}->>'lastName') ilike ${`%${q.query}%`}`,
            sql`${applications.snapshot}->'program'->>'name' ilike ${`%${q.query}%`}`,
            sql`${applications.snapshot}->'program'->>'code' ilike ${`%${q.query}%`}`,
          )
        : undefined,
    ];

    let page: Page<Application>;
    if (q.sort === 'appliedAt') {
      const ks = new Keyset(applications.appliedAt, applications.id, q.cursor);
      const rows = await this.dbs.read((db) =>
        db.select().from(applications).where(and(...filters, ks.where())).orderBy(...ks.orderBy()).limit(q.limit + 1),
      );
      page = ks.page(rows, q.limit, (r) => ({ v: r.appliedAt, id: r.id }));
    } else {
      const offset = offsetFromCursor(q.cursor);
      const order =
        q.sort === 'qualification'
          ? [asc(applications.qualificationStatus), desc(applications.appliedAt), asc(applications.id)]
          : [sql`${applications.matchScore} desc nulls last`, desc(applications.appliedAt), asc(applications.id)];
      const rows = await this.dbs.read((db) =>
        db.select().from(applications).where(and(...filters)).orderBy(...order).limit(q.limit + 1).offset(offset),
      );
      page = offsetPage(rows, q.limit, offset);
    }

    return new Page(await this.pipelineItems(page.items), page.nextCursor);
  }

  /**
   * PRD v4.1 §8.11a: every applicant of a company, across its jobs (the Applicants and Interview
   * tracking screens). Same item shape as the job pipeline, plus the job.
   */
  async listForCompany(
    actor: Actor,
    companyId: string,
    q: {
      stage?: Stage[];
      jobId?: string;
      qualification?: 'QUALIFIED' | 'NOT_QUALIFIED';
      query?: string;
      sort: 'appliedAt' | 'updatedAt';
      limit: number;
      cursor?: string;
    },
  ) {
    await this.dbs.read((db) => this.access.resolve(db, actor, companyId, { staffRead: true }));
    const col = q.sort === 'updatedAt' ? applications.updatedAt : applications.appliedAt;
    const ks = new Keyset(col, applications.id, q.cursor);
    const rows = await this.dbs.read((db) =>
      db
        .select({ a: applications, title: jobs.title })
        .from(applications)
        .innerJoin(jobs, eq(jobs.id, applications.jobId))
        .where(
          and(
            eq(applications.companyId, companyId),
            q.jobId ? eq(applications.jobId, q.jobId) : undefined,
            q.stage?.length ? inArray(applications.stage, q.stage) : undefined,
            q.qualification ? eq(applications.qualificationStatus, q.qualification) : undefined,
            q.query ? sql`(${applications.snapshot}->>'firstName') || ' ' || (${applications.snapshot}->>'lastName') ilike ${`%${q.query}%`}` : undefined,
            ks.where(),
          ),
        )
        .orderBy(...ks.orderBy())
        .limit(q.limit + 1),
    );
    const page = ks.page(rows, q.limit, (r) => ({ v: q.sort === 'updatedAt' ? r.a.updatedAt : r.a.appliedAt, id: r.a.id }));
    const items = await this.pipelineItems(page.items.map((r) => r.a));
    return new Page(
      items.map((item, i) => ({ ...item, job: { id: item.jobId, title: page.items[i].title } })),
      page.nextCursor,
    );
  }

  /** PRD v4.1 §8.11a: how many applicants sit at each stage, for the whole company or one job. */
  async stageCounts(actor: Actor, companyId: string, jobId?: string) {
    await this.dbs.read((db) => this.access.resolve(db, actor, companyId, { staffRead: true }));
    const rows = await this.dbs.read((db) =>
      db
        .select({ stage: applications.stage, n: sql<number>`count(*)::int` })
        .from(applications)
        .where(and(eq(applications.companyId, companyId), jobId ? eq(applications.jobId, jobId) : undefined))
        .groupBy(applications.stage),
    );
    const counts = Object.fromEntries(applicationStage.enumValues.map((s) => [s, 0])) as Record<Stage, number>;
    for (const r of rows) counts[r.stage] = r.n;
    return { jobId: jobId ?? null, counts, total: rows.reduce((t, r) => t + r.n, 0) };
  }

  private async pipelineItems(apps: Application[]) {
    const profiles = apps.length
      ? await this.dbs.read((db) =>
          db
            .select({ userId: studentProfiles.userId, photo: studentProfiles.profilePhotoFileId })
            .from(studentProfiles)
            .where(inArray(studentProfiles.userId, apps.map((a) => a.studentUserId))),
        )
      : [];
    const photoOf = new Map(profiles.map((p) => [p.userId, p.photo]));
    const items = [];
    for (const a of apps) {
      const snap = a.snapshot as unknown as ApplicationSnapshot;
      items.push({
        id: a.id,
        jobId: a.jobId,
        stage: a.stage,
        qualification: a.qualificationStatus,
        ...(a.matchScore !== null ? { matchScore: a.matchScore } : {}),
        appliedAt: a.appliedAt,
        updatedAt: a.updatedAt,
        student: {
          id: a.studentUserId,
          name: `${snap.firstName} ${snap.lastName}`,
          headline: snap.headline,
          learnerType: snap.learnerType,
          program: snap.program?.name ?? null,
          batchYear: snap.batchYear,
          totalExperienceMonths: snap.totalExperienceMonths,
          photoUrl: await this.photoUrl(photoOf.get(a.studentUserId)),
        },
      });
    }
    return items;
  }

  private async companyApplication(q: Queryable, companyId: string, applicationId: string, lock = false): Promise<Application> {
    const query = q.select().from(applications).where(and(eq(applications.id, applicationId), eq(applications.companyId, companyId))).limit(1);
    const [app] = lock ? await query.for('update') : await query;
    if (!app) throw new AppError('APPLICATION_NOT_FOUND');
    return app;
  }

  async getForCompany(actor: Actor, companyId: string, applicationId: string) {
    return this.dbs.read(async (db) => {
      const { company } = await this.access.resolve(db, actor, companyId, { staffRead: true });
      const app = await this.companyApplication(db, companyId, applicationId);
      return { view: await this.companyView(db, app, company.contactRevealStage), version: app.version };
    });
  }

  private async companyView(q: Queryable, app: Application, revealStage: string) {
    const revealed = app.stage !== 'WITHDRAWN' && (STAGE_RANK[app.stage] ?? 0) >= (STAGE_RANK[revealStage] ?? 3) && app.stage !== 'REJECTED';
    let contact = null;
    if (revealed) {
      // Contact details are read live, never from the snapshot (PRD §5.1, §5.3).
      const [c] = await q
        .select({ email: users.email, phone: studentProfiles.phone })
        .from(users)
        .innerJoin(studentProfiles, eq(studentProfiles.userId, users.id))
        .where(eq(users.id, app.studentUserId))
        .limit(1);
      contact = c ?? null;
    }
    const [resume] = await q
      .select({ resumeId: studentResumes.id, fileId: files.id, filename: files.filename })
      .from(studentResumes)
      .innerJoin(files, eq(files.id, studentResumes.fileId))
      .where(eq(studentResumes.id, app.resumeId))
      .limit(1);
    const history = await q
      .select({ h: applicationStageHistory, by: users.name })
      .from(applicationStageHistory)
      .leftJoin(users, eq(users.id, applicationStageHistory.actorUserId))
      .where(eq(applicationStageHistory.applicationId, app.id))
      .orderBy(asc(applicationStageHistory.createdAt));
    return {
      id: app.id,
      jobId: app.jobId,
      studentId: app.studentUserId,
      stage: app.stage,
      qualification: { status: app.qualificationStatus, reasons: app.qualificationReasons, computedAt: app.qualificationComputedAt },
      ...(app.matchScore !== null ? { matchScore: app.matchScore, matchBreakdown: app.matchBreakdown } : {}),
      snapshot: app.snapshot,
      contact,
      resume: resume ?? null,
      coverLetter: app.coverLetter,
      rejectionReason: app.rejectionReason,
      withdrawalReason: app.withdrawalReason,
      appliedAt: app.appliedAt,
      updatedAt: app.updatedAt,
      history: history.map(({ h, by }) => ({
        from: h.fromStage,
        to: h.toStage,
        by: h.actorUserId,
        byName: by,
        at: h.createdAt,
        reasonCode: h.reasonCode,
        messageToCandidate: h.messageToCandidate,
      })),
    };
  }

  async history(actor: Actor, companyId: string, applicationId: string) {
    const { view } = await this.getForCompany(actor, companyId, applicationId);
    return view.history;
  }

  async transition(actor: Actor, companyId: string, applicationId: string, expectedVersion: number | null, input: TransitionInput) {
    return this.dbs.tx(async (tx) => {
      const { company } = await this.access.resolve(tx, actor, companyId);
      const app = await this.companyApplication(tx, companyId, applicationId, true);
      if (expectedVersion !== null && app.version !== expectedVersion) throw new AppError('ETAG_MISMATCH');
      const row = await this.applyTransition(tx, actor, app, input);
      return { view: await this.companyView(tx, row, company.contactRevealStage), version: row.version };
    });
  }

  private async applyTransition(tx: Tx, actor: Actor, app: Application, input: TransitionInput): Promise<Application> {
    if (input.toStage === 'WITHDRAWN') throw new AppError('FORBIDDEN', 'Only the student can withdraw');
    if (input.toStage === 'REJECTED' && !input.reasonCode) {
      throw AppError.validation([{ field: 'reasonCode', code: 'REQUIRED', message: 'A reason code is required to reject' }]);
    }
    if (TERMINAL.includes(app.stage)) throw new AppError('INVALID_TRANSITION', `Application is ${app.stage}`);
    if (input.toStage !== 'REJECTED' && STAGE_RANK[input.toStage] <= STAGE_RANK[app.stage]) {
      throw new AppError('INVALID_TRANSITION', `Cannot move from ${app.stage} to ${input.toStage}`);
    }
    const [row] = await tx
      .update(applications)
      .set({
        stage: input.toStage,
        rejectionReason: input.toStage === 'REJECTED' ? input.reasonCode! : app.rejectionReason,
        version: sql`${applications.version} + 1`,
      })
      .where(eq(applications.id, app.id))
      .returning();
    await tx.insert(applicationStageHistory).values({
      applicationId: app.id,
      fromStage: app.stage,
      toStage: input.toStage,
      actorUserId: actor.userId,
      reasonCode: input.toStage === 'REJECTED' ? input.reasonCode : null,
      messageToCandidate: input.messageToCandidate ?? null,
    });
    if (input.notify) {
      const [job] = await tx.select({ title: jobs.title }).from(jobs).where(eq(jobs.id, app.jobId)).limit(1);
      await this.notifications.notify(tx, {
        userIds: [app.studentUserId],
        type: 'APPLICATION_STAGE_CHANGED',
        title: `${job?.title}: ${STAGE_LABEL[input.toStage]}`,
        body: input.messageToCandidate ?? `Your application moved to "${STAGE_LABEL[input.toStage]}".`,
        data: { applicationId: app.id, stage: input.toStage },
        link: `/applications/${app.id}`,
      });
    }
    return row;
  }

  /** P1: many applicants at once; each item succeeds or fails on its own. */
  async bulkTransition(actor: Actor, companyId: string, input: TransitionInput & { applicationIds: string[] }) {
    await this.flags.require('bulk_stage_moves');
    await this.dbs.read((db) => this.access.resolve(db, actor, companyId));
    const results = [];
    for (const id of [...new Set(input.applicationIds)]) {
      try {
        const { view } = await this.transition(actor, companyId, id, null, input);
        results.push({ applicationId: id, status: 'OK', stage: view.stage });
      } catch (err) {
        const e = err as AppError;
        results.push({ applicationId: id, status: 'ERROR', code: e.code ?? 'INTERNAL_ERROR', detail: e.message });
      }
    }
    return { moved: results.filter((r) => r.status === 'OK').length, failed: results.filter((r) => r.status === 'ERROR').length, results };
  }

  // ───────────── notes (private to the company) ─────────────

  async listNotes(actor: Actor, companyId: string, applicationId: string) {
    return this.dbs.read(async (db) => {
      await this.access.resolve(db, actor, companyId);
      await this.companyApplication(db, companyId, applicationId);
      const rows = await db
        .select({ n: applicationNotes, author: users.name })
        .from(applicationNotes)
        .innerJoin(users, eq(users.id, applicationNotes.authorUserId))
        .where(and(eq(applicationNotes.applicationId, applicationId), isNull(applicationNotes.deletedAt)))
        .orderBy(asc(applicationNotes.createdAt));
      return rows.map(({ n, author }) => this.noteView(n, author));
    });
  }

  private noteView(n: typeof applicationNotes.$inferSelect, author: string | null) {
    return { noteId: n.id, body: n.body, authorUserId: n.authorUserId, authorName: author, createdAt: n.createdAt, updatedAt: n.updatedAt };
  }

  async addNote(actor: Actor, companyId: string, applicationId: string, body: string) {
    return this.dbs.tx(async (tx) => {
      await this.access.resolve(tx, actor, companyId);
      await this.companyApplication(tx, companyId, applicationId);
      const [n] = await tx.insert(applicationNotes).values({ applicationId, companyId, authorUserId: actor.userId, body }).returning();
      return this.noteView(n, null);
    });
  }

  async editNote(actor: Actor, companyId: string, applicationId: string, noteId: string, body: string | null) {
    return this.dbs.tx(async (tx) => {
      await this.access.resolve(tx, actor, companyId);
      const [n] = await tx
        .select()
        .from(applicationNotes)
        .where(and(eq(applicationNotes.id, noteId), eq(applicationNotes.applicationId, applicationId), eq(applicationNotes.companyId, companyId), isNull(applicationNotes.deletedAt)))
        .limit(1);
      if (!n) throw new AppError('NOT_FOUND', 'Note not found');
      if (n.authorUserId !== actor.userId) throw new AppError('FORBIDDEN', 'Only the author can change a note');
      const [row] = await tx
        .update(applicationNotes)
        .set(body === null ? { deletedAt: new Date() } : { body })
        .where(eq(applicationNotes.id, noteId))
        .returning();
      return this.noteView(row, null);
    });
  }

  // ───────────── reapply grants (PRD §5.1, §8.10) ─────────────

  async grantReapply(actor: Actor, studentId: string, input: { jobId: string; reason: string }) {
    return this.dbs.tx(async (tx) => {
      const [student] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, studentId), eq(users.role, 'STUDENT'))).limit(1);
      if (!student) throw new AppError('NOT_FOUND', 'Student not found');
      const [last] = await tx
        .select({ stage: applications.stage, companyId: applications.companyId })
        .from(applications)
        .where(and(eq(applications.jobId, input.jobId), eq(applications.studentUserId, studentId)))
        .orderBy(desc(applications.appliedAt))
        .limit(1);
      if (!last) throw new AppError('APPLICATION_NOT_FOUND', 'The student has not applied to this job');
      if (!TERMINAL.includes(last.stage)) throw new AppError('INVALID_TRANSITION', 'The application is still open');
      if (actor.role === 'PORTAL_HR') await this.access.forStaff(tx, actor, last.companyId);
      const [grant] = await tx
        .insert(reapplyGrants)
        .values({ studentUserId: studentId, jobId: input.jobId, reason: input.reason, grantedBy: actor.userId, expiresAt: addDays(new Date(), GRANT_DAYS) })
        .returning();
      await this.notifications.notify(tx, {
        userIds: [studentId],
        type: 'REAPPLY_GRANTED',
        title: 'You can apply again',
        body: `HiLabs allowed you to apply to this job again within ${GRANT_DAYS} days.`,
        data: { jobId: input.jobId },
        link: `/jobs/${input.jobId}`,
      });
      return { grantId: grant.id, jobId: grant.jobId, expiresAt: grant.expiresAt, used: false };
    });
  }

  async listGrants(studentId: string) {
    const rows = await this.dbs.read((db) =>
      db.select().from(reapplyGrants).where(eq(reapplyGrants.studentUserId, studentId)).orderBy(desc(reapplyGrants.createdAt)),
    );
    return rows.map((g) => ({ grantId: g.id, jobId: g.jobId, reason: g.reason, grantedBy: g.grantedBy, expiresAt: g.expiresAt, used: !!g.usedAt, usedAt: g.usedAt }));
  }

  // ───────────── P2 match score ─────────────

  async scoreApplication(applicationId: string): Promise<void> {
    const [app] = await this.dbs.read((db) => db.select().from(applications).where(eq(applications.id, applicationId)).limit(1));
    if (!app) return;
    const [job] = await this.dbs.read((db) => db.select().from(jobs).where(eq(jobs.id, app.jobId)).limit(1));
    const reqSkills = await this.dbs.read((db) => this.jobSkillList(db, app.jobId));
    const [parse] = await this.dbs.read((db) => db.select({ text: resumeParses.text }).from(resumeParses).where(eq(resumeParses.resumeId, app.resumeId)).limit(1));
    const { score, breakdown } = matchScore({
      job: { title: job.title, description: job.description, skills: reqSkills, minExperienceMonths: job.minExperienceMonths, countInternships: job.countInternships },
      snapshot: app.snapshot as unknown as ApplicationSnapshot,
      resumeText: parse?.text,
    });
    await this.dbs.tx((tx) => tx.update(applications).set({ matchScore: score, matchBreakdown: breakdown }).where(eq(applications.id, applicationId)));
  }

  private async scoreMissing(jobId: string): Promise<void> {
    const pending = await this.dbs.read((db) =>
      db.select({ id: applications.id }).from(applications).where(and(eq(applications.jobId, jobId), isNull(applications.matchScore))).limit(500),
    );
    for (const p of pending) await this.scoreApplication(p.id);
  }
}

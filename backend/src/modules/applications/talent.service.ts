import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, ilike, inArray, or, SQL, sql } from 'drizzle-orm';
import type { Actor } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { Page } from '../../common/http/envelope.interceptor';
import { offsetFromCursor, offsetPage } from '../../common/http/paging';
import { Company, CompanyAccessService, isStaff } from '../../common/security/company-access.service';
import { DbService } from '../../db/db.service';
import {
  applications,
  companies,
  companyMemberships,
  files,
  jobInvitations,
  jobs,
  programs,
  studentCertifications,
  studentProfiles,
  studentSkills,
  talentProfileViews,
  users,
} from '../../db/schema';
import { OBJECT_STORAGE, ObjectStorage } from '../files/storage';
import { eligibleFor } from '../jobs/jobs.service';
import { NotificationsService } from '../notifications/notifications.service';
import { FeatureFlagsService } from '../settings/feature-flags.service';
import { PlatformSettingsService } from '../settings/platform-settings.service';
import { computeCompletion, totalExperienceMonths } from '../students/profile-metrics';
import { StudentProfileService } from '../students/student-profile.service';

/** Upper bound of candidates scored per search; scores are computed in code (PRD §4: never stored). */
const CANDIDATE_LIMIT = 3000;
const PHOTO_URL_TTL = 15 * 60;

export interface TalentQuery {
  skillIds?: string[];
  programId?: string;
  learnerType?: 'ENROLLED' | 'PLACEMENT_SUPPORT';
  cohort?: string;
  batchYear?: number;
  minTotalExperienceMonths?: number;
  location?: string;
  query?: string;
  limit: number;
  cursor?: string;
}

/** A company's talentScope as SQL over student_profiles (empty lists = no limit, PRD §4.3). */
function inScope(c: Company): SQL | undefined {
  const s = c.talentScope;
  return and(
    s.batchYears?.length ? inArray(studentProfiles.batchYear, s.batchYears) : undefined,
    s.programIds?.length ? inArray(studentProfiles.programId, s.programIds) : undefined,
    s.cohorts?.length ? inArray(studentProfiles.cohort, s.cohorts) : undefined,
    s.learnerTypes?.length ? inArray(studentProfiles.learnerType, s.learnerTypes) : undefined,
  );
}

@Injectable()
export class TalentService {
  constructor(
    private readonly dbs: DbService,
    private readonly access: CompanyAccessService,
    private readonly settings: PlatformSettingsService,
    private readonly flags: FeatureFlagsService,
    private readonly profiles: StudentProfileService,
    private readonly notifications: NotificationsService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  private async photoUrl(fileId: string | null): Promise<string | null> {
    if (!fileId) return null;
    const [f] = await this.dbs.read((db) => db.select().from(files).where(eq(files.id, fileId)).limit(1));
    if (!f || f.status !== 'READY' || f.deletedAt) return null;
    return this.storage.presignGet(f.storageKey, { filename: f.filename, contentType: f.detectedContentType ?? f.declaredContentType, expiresSeconds: PHOTO_URL_TTL });
  }

  /** PRD §8.12: discoverable, active, at or above the talent threshold, inside talentScope. */
  async search(actor: Actor, companyId: string, q: TalentQuery) {
    const { company } = await this.dbs.read((db) => this.access.resolve(db, actor, companyId, { activeCompany: true }));
    const s = await this.settings.get();
    const thresholds = { apply: s.applyCompletionThreshold, talentSearch: s.talentSearchCompletionThreshold };
    const skillIds = [...new Set(q.skillIds ?? [])];
    const candidates = await this.dbs.read((db) =>
      db
        .select({ p: studentProfiles, programName: programs.name })
        .from(studentProfiles)
        .innerJoin(users, eq(users.id, studentProfiles.userId))
        .leftJoin(programs, eq(programs.id, studentProfiles.programId))
        .where(
          and(
            eq(users.status, 'ACTIVE'),
            eq(studentProfiles.discoverable, true),
            inScope(company),
            q.programId ? eq(studentProfiles.programId, q.programId) : undefined,
            q.learnerType ? eq(studentProfiles.learnerType, q.learnerType) : undefined,
            q.cohort ? eq(studentProfiles.cohort, q.cohort) : undefined,
            q.batchYear !== undefined ? eq(studentProfiles.batchYear, q.batchYear) : undefined,
            q.location ? ilike(studentProfiles.location, `%${q.location}%`) : undefined,
            q.query ? or(ilike(studentProfiles.headline, `%${q.query}%`), ilike(studentProfiles.bio, `%${q.query}%`)) : undefined,
            skillIds.length
              ? sql`(select count(*) from ${studentSkills} ss where ss.user_id = ${studentProfiles.userId} and ss.skill_id in ${skillIds}) = ${skillIds.length}`
              : undefined,
          ),
        )
        .orderBy(sql`${studentProfiles.updatedAt} desc`, studentProfiles.userId)
        .limit(CANDIDATE_LIMIT),
    );

    const matches = [];
    for (const c of candidates) {
      const bundle = await this.dbs.read((db) => this.profiles.loadBundle(db, c.p.userId));
      const completion = computeCompletion(bundle, thresholds);
      if (completion.percentage < thresholds.talentSearch) continue;
      const months = totalExperienceMonths(bundle.experiences);
      if (q.minTotalExperienceMonths !== undefined && months < q.minTotalExperienceMonths) continue;
      matches.push({ c, bundle, completion: completion.percentage, months });
    }

    const offset = offsetFromCursor(q.cursor);
    const slice = matches.slice(offset, offset + q.limit + 1);
    const page = offsetPage(slice, q.limit, offset);
    const items = [];
    for (const m of page.items) {
      items.push({
        studentId: m.c.p.userId,
        name: `${m.c.p.firstName} ${m.c.p.lastName}`,
        headline: m.c.p.headline,
        learnerType: m.c.p.learnerType,
        program: m.c.programName,
        cohort: m.c.p.cohort,
        batchYear: m.c.p.batchYear,
        location: m.c.p.location,
        skills: m.bundle.skills.map((x) => x.name),
        totalExperienceMonths: m.months,
        profileCompletion: m.completion,
        photoUrl: await this.photoUrl(m.c.p.profilePhotoFileId),
      });
    }
    return new Page(items, page.nextCursor);
  }

  /**
   * PRD §8.12: full profile minus email, phone and date of birth, plus the current resume's
   * file id. Companies: discoverable students, or any student who applied to them. Views are
   * logged and capped per company per day.
   */
  async publicProfile(actor: Actor, studentId: string) {
    const [student] = await this.dbs.read((db) =>
      db
        .select({ p: studentProfiles, status: users.status })
        .from(studentProfiles)
        .innerJoin(users, eq(users.id, studentProfiles.userId))
        .where(eq(studentProfiles.userId, studentId))
        .limit(1),
    );
    if (!student || student.status !== 'ACTIVE') throw new AppError('NOT_FOUND', 'Student not found');

    let viewerCompanyId: string | null = null;
    if (!isStaff(actor)) {
      if (actor.role !== 'COMPANY_USER') throw new AppError('FORBIDDEN');
      const memberships = await this.dbs.read((db) =>
        db
          .select({ companyId: companyMemberships.companyId })
          .from(companyMemberships)
          .innerJoin(companies, eq(companies.id, companyMemberships.companyId))
          .where(and(eq(companyMemberships.userId, actor.userId), eq(companyMemberships.status, 'ACTIVE'), eq(companies.status, 'ACTIVE'))),
      );
      if (!memberships.length) throw new AppError('NOT_FOUND', 'Student not found');
      const ids = memberships.map((m) => m.companyId);
      const [appliedTo] = await this.dbs.read((db) =>
        db
          .select({ companyId: applications.companyId })
          .from(applications)
          .where(and(eq(applications.studentUserId, studentId), inArray(applications.companyId, ids)))
          .limit(1),
      );
      if (!appliedTo && !student.p.discoverable) throw new AppError('NOT_FOUND', 'Student not found');
      viewerCompanyId = appliedTo?.companyId ?? ids[0];

      const s = await this.settings.get();
      const [views] = await this.dbs.read((db) =>
        db
          .select({ n: sql<number>`count(*)::int` })
          .from(talentProfileViews)
          .where(and(eq(talentProfileViews.companyId, viewerCompanyId!), gt(talentProfileViews.createdAt, new Date(Date.now() - 86_400_000)))),
      );
      if ((views?.n ?? 0) >= s.talentProfileViewsPerCompanyPerDay) {
        throw new AppError('RATE_LIMIT_EXCEEDED', 'Daily profile view limit reached for your company', undefined, undefined, { 'Retry-After': '3600' });
      }
      await this.dbs.tx((tx) => tx.insert(talentProfileViews).values({ companyId: viewerCompanyId!, viewerUserId: actor.userId, studentUserId: studentId }));
    }

    const { profile } = await this.profileView(studentId);
    return profile;
  }

  /**
   * The profile as companies see it (no email, phone or date of birth), plus the full completion
   * breakdown for callers that may show it (HiLabs staff, PRD v4.1 §7.11). No access checks here.
   */
  async profileView(studentId: string) {
    const bundle = await this.dbs.read((db) => this.profiles.loadBundle(db, studentId));
    const s = await this.settings.get();
    const completion = computeCompletion(bundle, { apply: s.applyCompletionThreshold, talentSearch: s.talentSearchCompletionThreshold });
    const programId = bundle.profile.programId;
    const [program] = programId ? await this.dbs.read((db) => db.select().from(programs).where(eq(programs.id, programId)).limit(1)) : [];
    const certifications = await this.dbs.read((db) => db.select().from(studentCertifications).where(eq(studentCertifications.userId, studentId)));
    const strip = <T extends Record<string, unknown>>(r: T) => {
      const { userId: _u, ...rest } = r;
      return rest;
    };
    const p = bundle.profile;
    const profile = {
      studentId,
      firstName: p.firstName,
      lastName: p.lastName,
      headline: p.headline,
      bio: p.bio,
      location: p.location,
      profileData: p.profileData,
      experienceLevel: p.experienceLevel,
      learnerType: p.learnerType,
      program: program ? { programId: program.id, code: program.code, name: program.name } : null,
      cohort: p.cohort,
      batchYear: p.batchYear,
      totalExperienceMonths: totalExperienceMonths(bundle.experiences),
      profileCompletion: completion.percentage,
      profileComplete: completion.percentage >= 100,
      photoUrl: await this.photoUrl(p.profilePhotoFileId),
      skills: bundle.skills,
      educations: bundle.educations.map(strip),
      experiences: bundle.experiences.map(strip),
      projects: bundle.projects.map(strip),
      certifications: certifications.map(strip),
      currentResumeFileId: bundle.resumeFile?.status === 'READY' ? bundle.resumeFile.id : null,
    };
    return { profile, completion };
  }

  /** P1 "Invite to apply": a nudge to a talent-search result, for one of the company's open jobs. */
  async inviteToApply(actor: Actor, companyId: string, studentId: string, input: { jobId: string; message?: string }) {
    await this.flags.require('invite_to_apply');
    return this.dbs.tx(async (tx) => {
      const { company } = await this.access.resolve(tx, actor, companyId, { activeCompany: true });
      const [job] = await tx
        .select()
        .from(jobs)
        .where(and(eq(jobs.id, input.jobId), eq(jobs.companyId, companyId), eq(jobs.status, 'PUBLISHED'), gt(jobs.applicationDeadline, new Date())))
        .limit(1);
      if (!job) throw new AppError('JOB_NOT_OPEN', 'Invite to an open job of your company');
      const [student] = await tx
        .select({ p: studentProfiles })
        .from(studentProfiles)
        .innerJoin(users, eq(users.id, studentProfiles.userId))
        .where(and(eq(studentProfiles.userId, studentId), eq(studentProfiles.discoverable, true), eq(users.status, 'ACTIVE'), inScope(company)))
        .limit(1);
      if (!student) throw new AppError('NOT_FOUND', 'Student not found');
      const [eligible] = await tx.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.id, job.id), eligibleFor(student.p))).limit(1);
      if (!eligible) throw AppError.validation([{ field: 'jobId', code: 'NOT_ELIGIBLE', message: 'This student is outside the job eligibility' }]);
      const [inv] = await tx
        .insert(jobInvitations)
        .values({ companyId, jobId: job.id, studentUserId: studentId, invitedBy: actor.userId, message: input.message ?? null })
        .returning();
      await this.notifications.notify(tx, {
        userIds: [studentId],
        type: 'JOB_INVITATION',
        title: `${company.name} invited you to apply`,
        body: input.message ?? `${company.name} thinks you would be a good fit for ${job.title}.`,
        data: { jobId: job.id, companyId, invitationId: inv.id },
        link: `/jobs/${job.id}`,
      });
      return { invitationId: inv.id, jobId: job.id, studentId, createdAt: inv.createdAt };
    });
  }
}

import { Injectable } from '@nestjs/common';
import { and, asc, eq, ilike, inArray, or, SQL, sql } from 'drizzle-orm';
import type { Actor } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { Page } from '../../common/http/envelope.interceptor';
import { Keyset } from '../../common/http/paging';
import { DbService } from '../../db/db.service';
import { applications, applicationStage, applicationStageHistory, companies, jobs, programs, studentProfiles, userStatus, users } from '../../db/schema';
import type { ApplicationSnapshot } from '../jobs/qualification';
import { PlatformSettingsService } from '../settings/platform-settings.service';
import { computeCompletion } from '../students/profile-metrics';
import { StudentProfileService } from '../students/student-profile.service';
import { TalentService } from './talent.service';

type Stage = (typeof applicationStage.enumValues)[number];
type UserStatus = (typeof userStatus.enumValues)[number];

/** Furthest open or final stage first; WITHDRAWN and REJECTED only count when nothing else exists. */
const PLACEMENT_RANK: Record<Stage, number> = {
  HIRED: 8,
  OFFERED: 7,
  INTERVIEW: 6,
  SHORTLISTED: 5,
  UNDER_REVIEW: 4,
  APPLIED: 3,
  REJECTED: 2,
  WITHDRAWN: 1,
};

export interface StudentDirectoryQuery {
  programId?: string;
  cohort?: string;
  batchYear?: number;
  learnerType?: 'ENROLLED' | 'PLACEMENT_SUPPORT';
  status?: UserStatus;
  discoverable?: boolean;
  placementStage?: Stage;
  query?: string;
  limit: number;
  cursor?: string;
}

export interface PlacementQuery {
  stage?: Stage[];
  companyId?: string;
  jobId?: string;
  programId?: string;
  cohort?: string;
  batchYear?: number;
  learnerType?: 'ENROLLED' | 'PLACEMENT_SUPPORT';
  query?: string;
  limit: number;
  cursor?: string;
}

/**
 * HiLabs-side, read-only views of students and their applications (PRD v4.1 §7.11, §8.14).
 * HiLabs Admin sees everything. HiLabs HR sees every student, but application data only for the
 * companies assigned to them (PRD §2). Recruiter notes are never included.
 */
@Injectable()
export class OversightService {
  constructor(
    private readonly dbs: DbService,
    private readonly settings: PlatformSettingsService,
    private readonly profiles: StudentProfileService,
    private readonly talent: TalentService,
  ) {}

  /** Applications the caller may see: all for HiLabs Admin, assigned companies for HiLabs HR. */
  private scope(actor: Actor): SQL | undefined {
    return actor.role === 'PORTAL_HR' ? eq(companies.assignedPortalHrId, actor.userId) : undefined;
  }

  private async student(studentId: string) {
    const [row] = await this.dbs.read((db) =>
      db
        .select({ u: users, p: studentProfiles })
        .from(users)
        .innerJoin(studentProfiles, eq(studentProfiles.userId, users.id))
        .where(and(eq(users.id, studentId), eq(users.role, 'STUDENT')))
        .limit(1),
    );
    if (!row) throw new AppError('NOT_FOUND', 'Student not found');
    return row;
  }

  /** The furthest stage and the application count per student, within the caller's scope. */
  private async placementOf(actor: Actor, studentIds: string[]) {
    if (!studentIds.length) return new Map<string, { stage: Stage; jobTitle: string; companyName: string; updatedAt: Date; count: number }>();
    const rows = await this.dbs.read((db) =>
      db
        .select({ studentId: applications.studentUserId, stage: applications.stage, updatedAt: applications.updatedAt, jobTitle: jobs.title, companyName: companies.name })
        .from(applications)
        .innerJoin(jobs, eq(jobs.id, applications.jobId))
        .innerJoin(companies, eq(companies.id, applications.companyId))
        .where(and(inArray(applications.studentUserId, studentIds), this.scope(actor))),
    );
    const best = new Map<string, { stage: Stage; jobTitle: string; companyName: string; updatedAt: Date; count: number }>();
    for (const r of rows) {
      const cur = best.get(r.studentId);
      const count = (cur?.count ?? 0) + 1;
      const better = !cur || PLACEMENT_RANK[r.stage] > PLACEMENT_RANK[cur.stage] || (PLACEMENT_RANK[r.stage] === PLACEMENT_RANK[cur.stage] && r.updatedAt > cur.updatedAt);
      best.set(r.studentId, better ? { stage: r.stage, jobTitle: r.jobTitle, companyName: r.companyName, updatedAt: r.updatedAt, count } : { ...cur, count });
    }
    return best;
  }

  /** GET /admin/students: the learner directory. */
  async listStudents(actor: Actor, q: StudentDirectoryQuery) {
    const ks = new Keyset(users.createdAt, users.id, q.cursor);
    const placementFilter = q.placementStage
      ? sql`exists (select 1 from ${applications} a join ${companies} c on c.id = a.company_id where a.student_user_id = ${users.id} and a.stage = ${q.placementStage}${
          actor.role === 'PORTAL_HR' ? sql` and c.assigned_portal_hr_id = ${actor.userId}` : sql``
        })`
      : undefined;
    const rows = await this.dbs.read((db) =>
      db
        .select({ u: users, p: studentProfiles, programName: programs.name, programCode: programs.code })
        .from(users)
        .innerJoin(studentProfiles, eq(studentProfiles.userId, users.id))
        .leftJoin(programs, eq(programs.id, studentProfiles.programId))
        .where(
          and(
            eq(users.role, 'STUDENT'),
            q.status ? eq(users.status, q.status) : undefined,
            q.programId ? eq(studentProfiles.programId, q.programId) : undefined,
            q.cohort ? eq(studentProfiles.cohort, q.cohort) : undefined,
            q.batchYear !== undefined ? eq(studentProfiles.batchYear, q.batchYear) : undefined,
            q.learnerType ? eq(studentProfiles.learnerType, q.learnerType) : undefined,
            q.discoverable !== undefined ? eq(studentProfiles.discoverable, q.discoverable) : undefined,
            q.query
              ? or(
                  ilike(users.email, `%${q.query}%`),
                  sql`${studentProfiles.firstName} || ' ' || ${studentProfiles.lastName} ilike ${`%${q.query}%`}`,
                )
              : undefined,
            placementFilter,
            ks.where(),
          ),
        )
        .orderBy(...ks.orderBy())
        .limit(q.limit + 1),
    );
    const page = ks.page(rows, q.limit, (r) => ({ v: r.u.createdAt, id: r.u.id }));
    const s = await this.settings.get();
    const thresholds = { apply: s.applyCompletionThreshold, talentSearch: s.talentSearchCompletionThreshold };
    const placement = await this.placementOf(actor, page.items.map((r) => r.u.id));
    const items = [];
    for (const r of page.items) {
      const completion = computeCompletion(await this.dbs.read((db) => this.profiles.loadBundle(db, r.u.id)), thresholds);
      const best = placement.get(r.u.id);
      items.push({
        studentId: r.u.id,
        name: `${r.p.firstName} ${r.p.lastName}`,
        email: r.u.email,
        status: r.u.status,
        learnerType: r.p.learnerType,
        program: r.p.programId ? { programId: r.p.programId, code: r.programCode, name: r.programName } : null,
        cohort: r.p.cohort,
        batchYear: r.p.batchYear,
        discoverable: r.p.discoverable,
        profileCompletion: completion.percentage,
        completionLabel: completion.label,
        applicationCount: best?.count ?? 0,
        placement: best ? { stage: best.stage, jobTitle: best.jobTitle, companyName: best.companyName, updatedAt: best.updatedAt } : null,
        createdAt: r.u.createdAt,
      });
    }
    return new Page(items, page.nextCursor);
  }

  /** GET /admin/students/{studentId}: profile, account status and the completion breakdown. */
  async getStudent(actor: Actor, studentId: string) {
    const row = await this.student(studentId);
    const { profile, completion } = await this.talent.profileView(studentId);
    const placement = (await this.placementOf(actor, [studentId])).get(studentId);
    return {
      ...profile,
      email: row.u.email,
      status: row.u.status,
      discoverable: row.p.discoverable,
      deactivatedAt: row.u.deactivatedAt,
      lastLoginAt: row.u.lastLoginAt,
      createdAt: row.u.createdAt,
      completion,
      applicationCount: placement?.count ?? 0,
      placement: placement ? { stage: placement.stage, jobTitle: placement.jobTitle, companyName: placement.companyName, updatedAt: placement.updatedAt } : null,
    };
  }

  /** GET /admin/students/{studentId}/applications: read-only history, newest first. */
  async studentApplications(actor: Actor, studentId: string, q: { limit: number; cursor?: string }) {
    await this.student(studentId);
    const ks = new Keyset(applications.appliedAt, applications.id, q.cursor);
    const rows = await this.dbs.read((db) =>
      db
        .select({ a: applications, jobTitle: jobs.title, companyName: companies.name })
        .from(applications)
        .innerJoin(jobs, eq(jobs.id, applications.jobId))
        .innerJoin(companies, eq(companies.id, applications.companyId))
        .where(and(eq(applications.studentUserId, studentId), this.scope(actor), ks.where()))
        .orderBy(...ks.orderBy())
        .limit(q.limit + 1),
    );
    return ks.page(rows, q.limit, (r) => ({ v: r.a.appliedAt, id: r.a.id })).map((r) => this.placementView(r));
  }

  private placementView(r: { a: typeof applications.$inferSelect; jobTitle: string; companyName: string }) {
    const snap = r.a.snapshot as unknown as ApplicationSnapshot;
    return {
      id: r.a.id,
      stage: r.a.stage,
      appliedAt: r.a.appliedAt,
      updatedAt: r.a.updatedAt,
      closedAt: r.a.closedAt,
      job: { id: r.a.jobId, title: r.jobTitle },
      company: { id: r.a.companyId, name: r.companyName },
      student: {
        id: r.a.studentUserId,
        name: `${snap.firstName} ${snap.lastName}`,
        learnerType: snap.learnerType,
        program: snap.program?.name ?? null,
        cohort: snap.cohort,
        batchYear: snap.batchYear,
      },
    };
  }

  /** GET /admin/applications: placement tracking across companies, most recently moved first. */
  async listApplications(actor: Actor, q: PlacementQuery) {
    const ks = new Keyset(applications.updatedAt, applications.id, q.cursor);
    const rows = await this.dbs.read((db) =>
      db
        .select({ a: applications, jobTitle: jobs.title, companyName: companies.name })
        .from(applications)
        .innerJoin(jobs, eq(jobs.id, applications.jobId))
        .innerJoin(companies, eq(companies.id, applications.companyId))
        .innerJoin(studentProfiles, eq(studentProfiles.userId, applications.studentUserId))
        .where(
          and(
            this.scope(actor),
            q.stage?.length ? inArray(applications.stage, q.stage) : undefined,
            q.companyId ? eq(applications.companyId, q.companyId) : undefined,
            q.jobId ? eq(applications.jobId, q.jobId) : undefined,
            q.programId ? eq(studentProfiles.programId, q.programId) : undefined,
            q.cohort ? eq(studentProfiles.cohort, q.cohort) : undefined,
            q.batchYear !== undefined ? eq(studentProfiles.batchYear, q.batchYear) : undefined,
            q.learnerType ? eq(studentProfiles.learnerType, q.learnerType) : undefined,
            q.query ? sql`${studentProfiles.firstName} || ' ' || ${studentProfiles.lastName} ilike ${`%${q.query}%`}` : undefined,
            ks.where(),
          ),
        )
        .orderBy(...ks.orderBy())
        .limit(q.limit + 1),
    );
    return ks.page(rows, q.limit, (r) => ({ v: r.a.updatedAt, id: r.a.id })).map((r) => this.placementView(r));
  }

  /** GET /admin/applications/{applicationId}: one application with its stage history, no notes. */
  async getApplication(actor: Actor, applicationId: string) {
    const [row] = await this.dbs.read((db) =>
      db
        .select({ a: applications, jobTitle: jobs.title, companyName: companies.name })
        .from(applications)
        .innerJoin(jobs, eq(jobs.id, applications.jobId))
        .innerJoin(companies, eq(companies.id, applications.companyId))
        .where(and(eq(applications.id, applicationId), this.scope(actor)))
        .limit(1),
    );
    if (!row) throw new AppError('APPLICATION_NOT_FOUND');
    const history = await this.dbs.read((db) =>
      db
        .select({ h: applicationStageHistory, by: users.name })
        .from(applicationStageHistory)
        .leftJoin(users, eq(users.id, applicationStageHistory.actorUserId))
        .where(eq(applicationStageHistory.applicationId, applicationId))
        .orderBy(asc(applicationStageHistory.createdAt)),
    );
    return {
      ...this.placementView(row),
      rejectionReason: row.a.rejectionReason,
      withdrawalReason: row.a.withdrawalReason,
      history: history.map(({ h, by }) => ({ from: h.fromStage, to: h.toStage, byName: by, at: h.createdAt, reasonCode: h.reasonCode })),
    };
  }
}

import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { companies } from './companies';
import {
  applicationStage,
  employmentType,
  jobStatus,
  learnerType,
  qualificationStatus,
  rejectionReason,
  salaryPeriod,
  withdrawalReason,
  workMode,
} from './enums';
import { files } from './files';
import { users } from './identity';
import { skills, studentResumes } from './students';

const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
};

/** Empty arrays = open to all students (PRD §8.9). */
export type JobEligibility = {
  batchYears: number[];
  programIds: string[];
  learnerTypes: Array<(typeof learnerType.enumValues)[number]>;
};

export const jobs = pgTable(
  'jobs',
  {
    id: uuid().primaryKey().defaultRandom(),
    companyId: uuid()
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    title: text().notNull(),
    description: text().notNull(),
    employmentType: employmentType().notNull(),
    workMode: workMode().notNull(),
    locations: text().array().notNull().default(sql`'{}'::text[]`),
    openings: integer().notNull().default(1),
    salaryMin: numeric({ precision: 12, scale: 2 }),
    salaryMax: numeric({ precision: 12, scale: 2 }),
    salaryCurrency: text().notNull().default('INR'),
    salaryPeriod: salaryPeriod(),
    salaryVisible: boolean().notNull().default(true),
    minExperienceMonths: integer().notNull().default(0),
    countInternships: boolean().notNull().default(false),
    eligibility: jsonb().$type<JobEligibility>().notNull().default({ batchYears: [], programIds: [], learnerTypes: [] }),
    applicationDeadline: timestamp({ withTimezone: true }).notNull(),
    status: jobStatus().notNull().default('DRAFT'),
    publishedAt: timestamp({ withTimezone: true }),
    closedAt: timestamp({ withTimezone: true }),
    closedReason: text(),
    createdBy: uuid()
      .notNull()
      .references(() => users.id),
    version: integer().notNull().default(1),
    ...timestamps,
  },
  (t) => [
    index('jobs_company_status_idx').on(t.companyId, t.status),
    index('jobs_published_idx')
      .on(t.publishedAt.desc(), t.id)
      .where(sql`${t.status} = 'PUBLISHED'`),
    check('jobs_salary_range', sql`${t.salaryMin} is null or ${t.salaryMax} is null or ${t.salaryMax} >= ${t.salaryMin}`),
    check('jobs_openings_positive', sql`${t.openings} > 0`),
    check('jobs_min_experience_nonnegative', sql`${t.minExperienceMonths} >= 0`),
  ],
);

export const jobSkills = pgTable(
  'job_skills',
  {
    jobId: uuid()
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    skillId: uuid()
      .notNull()
      .references(() => skills.id),
    mandatory: boolean().notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.jobId, t.skillId] }), index('job_skills_skill_idx').on(t.skillId)],
);

export const savedJobs = pgTable(
  'saved_jobs',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    jobId: uuid()
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    deadlineReminderSentAt: timestamp({ withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.jobId] })],
);

/** PRD §5.1: one-shot exception for one student + one job, lapses after 14 days. */
export const reapplyGrants = pgTable(
  'reapply_grants',
  {
    id: uuid().primaryKey().defaultRandom(),
    studentUserId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    jobId: uuid()
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    reason: text().notNull(),
    grantedBy: uuid()
      .notNull()
      .references(() => users.id),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    usedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('reapply_grants_student_job_idx').on(t.studentUserId, t.jobId)],
);

export type QualificationReason = { code: 'MISSING_SKILL'; skill: string } | {
  code: 'EXPERIENCE_BELOW_MINIMUM';
  months: number;
  requiredMonths: number;
};

export const applications = pgTable(
  'applications',
  {
    id: uuid().primaryKey().defaultRandom(),
    jobId: uuid()
      .notNull()
      .references(() => jobs.id),
    companyId: uuid()
      .notNull()
      .references(() => companies.id),
    studentUserId: uuid()
      .notNull()
      .references(() => users.id),
    resumeId: uuid()
      .notNull()
      .references(() => studentResumes.id),
    resumeFileId: uuid()
      .notNull()
      .references(() => files.id),
    coverLetter: text(),
    stage: applicationStage().notNull().default('APPLIED'),
    /** Immutable profile at time of applying; no phone or date of birth (PRD §5.1). */
    snapshot: jsonb().$type<Record<string, unknown>>().notNull(),
    qualificationStatus: qualificationStatus().notNull(),
    qualificationReasons: jsonb().$type<QualificationReason[]>().notNull().default([]),
    qualificationComputedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    rejectionReason: rejectionReason(),
    withdrawalReason: withdrawalReason(),
    withdrawalNote: text(),
    reapplyGrantId: uuid().references(() => reapplyGrants.id),
    /** AI match score 0–100 and its parts (PRD §10.2, P2). Null until computed. */
    matchScore: integer(),
    matchBreakdown: jsonb().$type<Record<string, number>>(),
    version: integer().notNull().default(1),
    appliedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    // PRD §5.1: one OPEN application per student per job; history rows stay.
    uniqueIndex('applications_one_open_per_job_key')
      .on(t.jobId, t.studentUserId)
      .where(sql`${t.stage} not in ('HIRED', 'REJECTED', 'WITHDRAWN')`),
    index('applications_job_stage_idx').on(t.jobId, t.stage, t.appliedAt),
    index('applications_student_idx').on(t.studentUserId, t.appliedAt.desc()),
    index('applications_company_idx').on(t.companyId),
  ],
);

export const applicationStageHistory = pgTable(
  'application_stage_history',
  {
    id: uuid().primaryKey().defaultRandom(),
    applicationId: uuid()
      .notNull()
      .references(() => applications.id, { onDelete: 'cascade' }),
    fromStage: applicationStage(),
    toStage: applicationStage().notNull(),
    actorUserId: uuid().references(() => users.id),
    reasonCode: text(),
    messageToCandidate: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('application_stage_history_app_idx').on(t.applicationId, t.createdAt)],
);

/** Private to active members of the company (PRD §8.11). */
export const applicationNotes = pgTable(
  'application_notes',
  {
    id: uuid().primaryKey().defaultRandom(),
    applicationId: uuid()
      .notNull()
      .references(() => applications.id, { onDelete: 'cascade' }),
    companyId: uuid()
      .notNull()
      .references(() => companies.id),
    authorUserId: uuid()
      .notNull()
      .references(() => users.id),
    body: text().notNull(),
    ...timestamps,
    deletedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index('application_notes_app_idx').on(t.applicationId, t.createdAt)],
);

/** Each talent-profile view, for the per-company daily cap and scraping review (PRD §8.12). */
export const talentProfileViews = pgTable(
  'talent_profile_views',
  {
    id: uuid().primaryKey().defaultRandom(),
    companyId: uuid()
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    viewerUserId: uuid()
      .notNull()
      .references(() => users.id),
    studentUserId: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('talent_profile_views_company_day_idx').on(t.companyId, t.createdAt)],
);

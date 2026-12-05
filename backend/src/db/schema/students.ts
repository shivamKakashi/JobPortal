import { sql } from 'drizzle-orm';
import {
  AnyPgColumn,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  allowlistStatus,
  employmentType,
  experienceLevel,
  experienceType,
  importStatus,
  learnerType,
  programStatus,
  workMode,
} from './enums';
import { files } from './files';
import { users } from './identity';

const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
};

/** HiLabs program catalog (PRD §3.6). */
export const programs = pgTable('programs', {
  id: uuid().primaryKey().defaultRandom(),
  code: text().notNull().unique(),
  name: text().notNull(),
  status: programStatus().notNull().default('ACTIVE'),
  createdBy: uuid().references(() => users.id),
  ...timestamps,
});

export const studentEmailImports = pgTable('student_email_imports', {
  id: uuid().primaryKey().defaultRandom(),
  fileId: uuid()
    .notNull()
    .references(() => files.id),
  status: importStatus().notNull().default('PROCESSING'),
  defaults: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  totalRows: integer().notNull().default(0),
  added: integer().notNull().default(0),
  duplicates: integer().notNull().default(0),
  invalid: integer().notNull().default(0),
  errors: jsonb().$type<Array<{ row: number; email: string | null; code: string }>>().notNull().default([]),
  createdBy: uuid()
    .notNull()
    .references(() => users.id),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp({ withTimezone: true }),
});

/** Who may sign up as a student (PRD §3.1). Claimed atomically with account creation. */
export const studentAllowlistEntries = pgTable(
  'student_allowlist_entries',
  {
    id: uuid().primaryKey().defaultRandom(),
    email: text().notNull().unique(),
    firstName: text(),
    lastName: text(),
    rollNumber: text(),
    learnerType: learnerType().notNull(),
    programId: uuid().references(() => programs.id),
    cohort: text(),
    batchYear: integer(),
    status: allowlistStatus().notNull().default('AVAILABLE'),
    importId: uuid().references(() => studentEmailImports.id),
    claimedByUserId: uuid().references(() => users.id),
    claimedAt: timestamp({ withTimezone: true }),
    revokedAt: timestamp({ withTimezone: true }),
    revokedBy: uuid().references(() => users.id),
    createdBy: uuid().references(() => users.id),
    ...timestamps,
  },
  (t) => [
    check('allowlist_email_lowercase', sql`${t.email} = lower(${t.email})`),
    check(
      'allowlist_program_matches_type',
      sql`(${t.learnerType} = 'ENROLLED' and ${t.programId} is not null) or (${t.learnerType} = 'PLACEMENT_SUPPORT' and ${t.programId} is null)`,
    ),
    index('allowlist_filter_idx').on(t.status, t.learnerType, t.programId, t.batchYear),
  ],
);

/**
 * One per student account. learnerType/programId/cohort/batchYear are copied from the
 * allowlist and are read-only for the student (PRD §3.6). `version` drives the ETag.
 */
export const studentProfiles = pgTable(
  'student_profiles',
  {
    userId: uuid()
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    firstName: text().notNull(),
    lastName: text().notNull(),
    phone: text(),
    headline: text(),
    bio: text(),
    location: text(),
    dateOfBirth: date({ mode: 'string' }),
    profilePhotoFileId: uuid().references(() => files.id),
    profileData: jsonb()
      .$type<{ githubUrl?: string; linkedinUrl?: string; portfolioUrl?: string }>()
      .notNull()
      .default({}),
    experienceLevel: experienceLevel(),
    discoverable: boolean().notNull().default(true),
    learnerType: learnerType().notNull(),
    programId: uuid().references(() => programs.id),
    cohort: text(),
    batchYear: integer(),
    currentResumeId: uuid().references((): AnyPgColumn => studentResumes.id),
    version: integer().notNull().default(1),
    skillsVersion: integer().notNull().default(1),
    ...timestamps,
  },
  (t) => [index('student_profiles_talent_idx').on(t.discoverable, t.learnerType, t.programId, t.batchYear)],
);

export const studentEducations = pgTable(
  'student_educations',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    institution: text().notNull(),
    degree: text(),
    fieldOfStudy: text(),
    startDate: date({ mode: 'string' }).notNull(),
    endDate: date({ mode: 'string' }),
    grade: text(),
    description: text(),
    ...timestamps,
  },
  (t) => [
    index('student_educations_user_idx').on(t.userId),
    check('educations_date_range', sql`${t.endDate} is null or ${t.endDate} >= ${t.startDate}`),
  ],
);

/** The single source of work history (PRD D6 / §4.2). Total experience is computed from these. */
export const studentExperiences = pgTable(
  'student_experiences',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    companyName: text().notNull(),
    title: text().notNull(),
    type: experienceType().notNull(),
    location: text(),
    startDate: date({ mode: 'string' }).notNull(),
    endDate: date({ mode: 'string' }),
    isCurrent: boolean().notNull().default(false),
    description: text(),
    ...timestamps,
  },
  (t) => [
    index('student_experiences_user_idx').on(t.userId),
    check(
      'experiences_date_range',
      sql`(${t.isCurrent} and ${t.endDate} is null) or (not ${t.isCurrent} and ${t.endDate} is not null and ${t.endDate} >= ${t.startDate})`,
    ),
  ],
);

export const studentProjects = pgTable(
  'student_projects',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text().notNull(),
    description: text(),
    url: text(),
    repoUrl: text(),
    technologies: text().array().notNull().default(sql`'{}'::text[]`),
    startDate: date({ mode: 'string' }),
    endDate: date({ mode: 'string' }),
    ...timestamps,
  },
  (t) => [index('student_projects_user_idx').on(t.userId)],
);

export const studentCertifications = pgTable(
  'student_certifications',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    issuer: text(),
    issueDate: date({ mode: 'string' }),
    expiryDate: date({ mode: 'string' }),
    credentialId: text(),
    credentialUrl: text(),
    ...timestamps,
  },
  (t) => [index('student_certifications_user_idx').on(t.userId)],
);

/** Skill catalog shared by student profiles and jobs. */
export const skills = pgTable(
  'skills',
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    normalizedName: text().notNull(),
    createdBy: uuid().references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('skills_normalized_name_key').on(t.normalizedName)],
);

export const studentSkills = pgTable(
  'student_skills',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    skillId: uuid()
      .notNull()
      .references(() => skills.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.skillId] }), index('student_skills_skill_idx').on(t.skillId)],
);

export const studentPreferences = pgTable('student_preferences', {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  preferredLocations: text().array().notNull().default(sql`'{}'::text[]`),
  workModes: workMode().array().notNull().default(sql`'{}'`),
  employmentTypes: employmentType().array().notNull().default(sql`'{}'`),
  expectedSalaryMin: integer(),
  expectedSalaryCurrency: text().notNull().default('INR'),
  availableFrom: date({ mode: 'string' }),
  openToRelocate: boolean().notNull().default(false),
  version: integer().notNull().default(1),
  ...timestamps,
});

export const studentResumes = pgTable(
  'student_resumes',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    fileId: uuid()
      .notNull()
      .unique()
      .references(() => files.id),
    label: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index('student_resumes_user_idx').on(t.userId)],
);

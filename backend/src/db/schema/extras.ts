import { boolean, index, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { companies } from './companies';
import { users } from './identity';
import { jobs } from './jobs';
import { studentResumes } from './students';
import { files } from './files';

/** Per-event email opt-out (PRD §5.4, P1). In-app notices are always on; security email ignores this. */
export const notificationPreferences = pgTable(
  'notification_preferences',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text().notNull(),
    emailEnabled: boolean().notNull().default(true),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.type] })],
);

/** "Invite to apply" from talent search (PRD §5.3, P1). One invite per job + student. */
export const jobInvitations = pgTable(
  'job_invitations',
  {
    id: uuid().primaryKey().defaultRandom(),
    companyId: uuid()
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    jobId: uuid()
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    studentUserId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    invitedBy: uuid()
      .notNull()
      .references(() => users.id),
    message: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('job_invitations_job_student_key').on(t.jobId, t.studentUserId)],
);

/** In-app thread between a company and HiLabs (PRD §7.10, P2). */
export const supportMessages = pgTable(
  'support_messages',
  {
    id: uuid().primaryKey().defaultRandom(),
    companyId: uuid()
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    authorUserId: uuid()
      .notNull()
      .references(() => users.id),
    fromHilabs: boolean().notNull(),
    body: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('support_messages_company_idx').on(t.companyId, t.createdAt)],
);

/** Admin-managed option lists for search UIs (PRD §7.10, P2). Single row keyed 'default'. */
export const searchFilters = pgTable('search_filters', {
  key: text().primaryKey(),
  config: jsonb().$type<SearchFilterConfig>().notNull(),
  updatedBy: uuid().references(() => users.id),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export type SearchFilterConfig = {
  locations: string[];
  featuredSkillIds: string[];
  salaryBands: Array<{ label: string; min: number | null; max: number | null }>;
};

/** Text extracted from a resume and the fields read from it (PRD §7.6, P2). */
export const resumeParses = pgTable('resume_parses', {
  resumeId: uuid()
    .primaryKey()
    .references(() => studentResumes.id, { onDelete: 'cascade' }),
  fileId: uuid()
    .notNull()
    .references(() => files.id),
  status: text().notNull().default('PENDING'),
  text: text(),
  parsed: jsonb().$type<Record<string, unknown>>(),
  error: text(),
  parsedAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

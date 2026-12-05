import { sql } from 'drizzle-orm';
import {
  AnyPgColumn,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  companyOnboardingRoute,
  companyStatus,
  contactRevealStage,
  invitationStatus,
  learnerType,
  membershipRole,
  membershipStatus,
} from './enums';
import { files } from './files';
import { users } from './identity';

const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
};

export type VerificationChecklist = { websiteChecked: boolean; linkedinChecked: boolean; gstinChecked: boolean };
/** Empty arrays = no limit (PRD §4.3, §8.13). */
export type TalentScope = {
  batchYears: number[];
  programIds: string[];
  cohorts: string[];
  learnerTypes: Array<(typeof learnerType.enumValues)[number]>;
};

/** Route A: private link from HiLabs HR; the admin self-registers (PRD §3.2). */
export const companyRegistrationInvitations = pgTable(
  'company_registration_invitations',
  {
    id: uuid().primaryKey().defaultRandom(),
    proposedCompanyName: text().notNull(),
    contactEmail: text().notNull(),
    preApproved: boolean().notNull().default(false),
    note: text(),
    tokenHash: text().notNull().unique(),
    status: invitationStatus().notNull().default('PENDING'),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdBy: uuid()
      .notNull()
      .references(() => users.id),
    acceptedAt: timestamp({ withTimezone: true }),
    companyId: uuid().references((): AnyPgColumn => companies.id),
    revokedAt: timestamp({ withTimezone: true }),
    revokedBy: uuid().references(() => users.id),
    extendedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [index('company_invitations_status_idx').on(t.status, t.createdBy)],
);

export const companies = pgTable(
  'companies',
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    website: text(),
    location: text(),
    linkedinUrl: text(),
    gstin: text(),
    description: text(),
    industry: text(),
    sizeRange: text(),
    logoFileId: uuid().references(() => files.id),
    status: companyStatus().notNull().default('PENDING_ADMIN'),
    onboardingRoute: companyOnboardingRoute().notNull(),
    registrationInvitationId: uuid().references(() => companyRegistrationInvitations.id),
    preApproved: boolean().notNull().default(false),
    restrictHrInvitesToDomains: boolean().notNull().default(false),
    contactRevealStage: contactRevealStage().notNull().default('SHORTLISTED'),
    talentScope: jsonb()
      .$type<TalentScope>()
      .notNull()
      .default({ batchYears: [], programIds: [], cohorts: [], learnerTypes: [] }),
    assignedPortalHrId: uuid().references(() => users.id),
    verificationChecklist: jsonb().$type<VerificationChecklist>(),
    verificationNote: text(),
    decidedBy: uuid().references(() => users.id),
    decidedAt: timestamp({ withTimezone: true }),
    decisionReason: text(),
    statusReason: text(),
    createdBy: uuid().references(() => users.id),
    version: integer().notNull().default(1),
    ...timestamps,
  },
  (t) => [index('companies_status_idx').on(t.status), index('companies_assigned_hr_idx').on(t.assignedPortalHrId)],
);

/** PRD §3.4. A domain belongs to at most one company; free-mail domains are rejected in code. */
export const companyDomains = pgTable(
  'company_domains',
  {
    id: uuid().primaryKey().defaultRandom(),
    companyId: uuid()
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    domain: text().notNull(),
    verifiedAt: timestamp({ withTimezone: true }),
    verifiedBy: uuid().references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('company_domains_domain_key').on(t.domain),
    check('company_domains_lowercase', sql`${t.domain} = lower(${t.domain})`),
  ],
);

/** PRD §3.3. Email is locked to the invite; only one open invite per company + email. */
export const hrInvitations = pgTable(
  'hr_invitations',
  {
    id: uuid().primaryKey().defaultRandom(),
    companyId: uuid()
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    email: text().notNull(),
    membershipRole: membershipRole().notNull().default('COMPANY_HR'),
    preApproved: boolean().notNull().default(false),
    tokenHash: text().notNull().unique(),
    status: invitationStatus().notNull().default('PENDING'),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    invitedBy: uuid()
      .notNull()
      .references(() => users.id),
    acceptedAt: timestamp({ withTimezone: true }),
    acceptedUserId: uuid().references(() => users.id),
    revokedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('hr_invitations_one_pending_key')
      .on(t.companyId, t.email)
      .where(sql`${t.status} = 'PENDING'`),
  ],
);

/** A membership in PENDING status is a "membership request" (PRD §7.4). */
export const companyMemberships = pgTable(
  'company_memberships',
  {
    id: uuid().primaryKey().defaultRandom(),
    companyId: uuid()
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: membershipRole().notNull(),
    status: membershipStatus().notNull().default('PENDING'),
    invitationId: uuid().references(() => hrInvitations.id),
    decidedBy: uuid().references(() => users.id),
    decidedAt: timestamp({ withTimezone: true }),
    decisionReason: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('company_memberships_company_user_key').on(t.companyId, t.userId),
    index('company_memberships_user_idx').on(t.userId),
  ],
);

/** Recruiter profile, filled at invite acceptance (PRD §3.3). */
export const companyUserProfiles = pgTable('company_user_profiles', {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  designation: text(),
  phone: text(),
  linkedinUrl: text(),
  photoFileId: uuid().references(() => files.id),
  version: integer().notNull().default(1),
  ...timestamps,
});

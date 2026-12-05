import type { Stage } from '@/features/applications/types';
import type { Completion, CompletionLabel } from '@/features/student-profile/types';
import type { PublicProfile } from '@/features/talent/types';
import type { Company, CompanyStatus, ContactRevealStage, Member, TalentScope } from '@/features/companies/types';
import type { LearnerType } from '@/features/student-profile/types';

/* ── Companies ── */

export interface VerificationChecklist {
  websiteChecked: boolean;
  linkedinChecked: boolean;
  gstinChecked: boolean;
}

/** A company as HiLabs staff see it: the public record plus review and membership details. */
export interface AdminCompany extends Company {
  verificationChecklist: VerificationChecklist | null;
  verificationNote: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  statusReason: string | null;
  version?: number;
  members?: Member[];
}

export interface AdminCompanyQuery {
  status?: CompanyStatus;
  query?: string;
  limit?: number;
}

/** Route B: HiLabs creates the company and its admin. */
export interface NewCompany {
  name: string;
  website?: string;
  location?: string;
  linkedinUrl?: string;
  gstin?: string;
  emailDomains: string[];
  admin: { name: string; email: string };
  verificationChecklist: VerificationChecklist;
  note?: string;
  assignedPortalHrId?: string;
}

export type CompanyDecision =
  | { kind: 'approve' | 'reject'; verificationChecklist: VerificationChecklist; reason?: string }
  | { kind: 'suspend' | 'reactivate'; reason: string };

export interface CompanyPermissions {
  contactRevealStage: ContactRevealStage;
  talentScope: TalentScope;
  reason: string;
}

export type OverrideTarget = 'COMPANY' | 'APPLICATION' | 'JOB' | 'MEMBERSHIP';

/** PRD §8.13: an audited exception to the normal rules. */
export interface Override {
  targetType: OverrideTarget;
  targetId: string;
  action: string;
  payload: Record<string, string>;
  reason: string;
}

/* ── Company invitations (route A) ── */

export type CompanyInvitationStatus = 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';

export interface CompanyInvitation {
  invitationId: string;
  proposedCompanyName: string;
  contactEmail: string;
  preApproved: boolean;
  note: string | null;
  status: CompanyInvitationStatus;
  expiresAt: string;
  companyId: string | null;
  createdAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  extendedAt: string | null;
}

export interface NewCompanyInvitation {
  proposedCompanyName: string;
  contactEmail: string;
  preApproved: boolean;
  note?: string;
}

/* ── Staff ── */

export type StaffRole = 'PORTAL_HR' | 'MASTER_ADMIN';

export interface Staff {
  userId: string;
  name: string;
  email: string;
  role: StaffRole;
  status: 'PENDING_ACTIVATION' | 'ACTIVE' | 'DEACTIVATED';
  lastLoginAt: string | null;
  createdAt: string;
  assignedCompanies: number;
}

/* ── Learner allowlist and student tools ── */

export interface AllowlistEntry {
  entryId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  rollNumber: string | null;
  learnerType: LearnerType;
  programId: string | null;
  programCode: string | null;
  cohort: string | null;
  batchYear: number | null;
  status: 'AVAILABLE' | 'CLAIMED' | 'REVOKED';
  importId: string | null;
  claimedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface AllowlistQuery {
  status?: AllowlistEntry['status'];
  learnerType?: LearnerType;
  programId?: string;
  cohort?: string;
  batchYear?: string;
  query?: string;
  limit?: number;
}

/** Enrolment values sent with imports, single entries and corrections. Empty fields are left out. */
export interface Enrolment {
  learnerType?: LearnerType;
  programCode?: string;
  cohort?: string;
  batchYear?: number;
}

export interface ImportReport {
  importId: string;
  status: 'PROCESSING' | 'COMPLETED' | 'FAILED';
  totalRows?: number;
  added?: number;
  duplicates?: number;
  invalid?: number;
  errors?: { row: number; code: string; email?: string }[];
}

export type StudentAction =
  | { type: 'deactivate' | 'reactivate'; reason?: string }
  | { type: 'reapply'; jobId: string; reason: string }
  | { type: 'enrolment'; enrolment: Enrolment };

/* ── Platform ── */

export interface PlatformSettings {
  hrInvitationTtlDays: number;
  companyInvitationTtlDays: number;
  applyCompletionThreshold: number;
  talentSearchCompletionThreshold: number;
  maxApplicationsPerStudentPerDay: number;
  talentProfileViewsPerCompanyPerDay: number;
  idleSessionTimeoutMinutes: number;
  reapplyCooldownDays: number;
  version: number;
  updatedAt: string;
}
export type PlatformSettingKey = keyof Omit<PlatformSettings, 'version' | 'updatedAt'>;

export interface FeatureFlag {
  key: string;
  enabled: boolean;
  description: string | null;
  updatedAt: string;
}

export interface SearchFilters {
  locations: string[];
  featuredSkillIds: string[];
  salaryBands: { label: string; min: number | null; max: number | null }[];
}

export interface AuditLog {
  id: number;
  actorUserId: string | null;
  actorName: string | null;
  actorRole: string | null;
  action: string;
  targetType: string;
  targetId: string;
  companyId: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
  ip: string | null;
  createdAt: string;
}

export interface AuditQuery {
  targetType?: string;
  action?: string;
  targetId?: string;
  from?: string;
  to?: string;
  limit?: number;
}

export interface Metrics {
  students: { total: number; discoverable: number; byStatus: Record<string, number> };
  allowlist: Record<string, number>;
  companies: Record<string, number>;
  jobs: Record<string, number>;
  applications: { byStage: Record<string, number>; last30Days: number };
  generatedAt: string;
}

/* ── Oversight: student directory and placements (PRD v4.1 §7.11) ── */

export type UserStatus = 'PENDING_ACTIVATION' | 'ACTIVE' | 'DEACTIVATED';

/** A learner's furthest application, for PORTAL_HR only within their assigned companies. */
export interface PlacementSummary {
  stage: Stage;
  jobTitle: string;
  companyName: string;
  updatedAt: string;
}

/** One row of GET /admin/students. */
export interface DirectoryStudent {
  studentId: string;
  name: string;
  email: string;
  status: UserStatus;
  learnerType: LearnerType;
  program: { programId: string; code: string; name: string } | null;
  cohort: string | null;
  batchYear: number | null;
  discoverable: boolean;
  profileCompletion: number;
  completionLabel: CompletionLabel;
  applicationCount: number;
  placement: PlacementSummary | null;
  createdAt: string;
}

export interface StudentDirectoryQuery {
  programId?: string;
  cohort?: string;
  batchYear?: number;
  learnerType?: LearnerType;
  status?: UserStatus;
  discoverable?: boolean;
  /** Learners with an application at this stage. */
  placementStage?: Stage;
  /** Name or email. */
  query?: string;
  limit?: number;
}

/** GET /admin/students/{studentId} */
export interface AdminStudent extends PublicProfile {
  email: string;
  status: UserStatus;
  discoverable: boolean;
  deactivatedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  completion: Completion;
  applicationCount: number;
  placement: PlacementSummary | null;
}

/** One application as HiLabs staff see it (no notes, no resume). */
export interface Placement {
  id: string;
  stage: Stage;
  appliedAt: string;
  updatedAt: string;
  closedAt: string | null;
  job: { id: string; title: string };
  company: { id: string; name: string };
  student: { id: string; name: string; learnerType: LearnerType; program: string | null; cohort: string | null; batchYear: number | null };
}

export interface PlacementDetail extends Placement {
  rejectionReason: string | null;
  withdrawalReason: string | null;
  history: { from: Stage | null; to: Stage; byName: string | null; at: string; reasonCode: string | null }[];
}

export interface PlacementQuery {
  stage?: Stage[];
  companyId?: string;
  jobId?: string;
  programId?: string;
  cohort?: string;
  batchYear?: number;
  learnerType?: LearnerType;
  query?: string;
  limit?: number;
}

/** GET /admin/students/{id}/reapply-grants */
export interface ReapplyGrant {
  grantId: string;
  jobId: string;
  reason: string;
  grantedBy: string;
  expiresAt: string;
  used: boolean;
  usedAt: string | null;
}

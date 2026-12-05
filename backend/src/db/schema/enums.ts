import { pgEnum } from 'drizzle-orm/pg-core';

// Identity
export const userRole = pgEnum('user_role', ['MASTER_ADMIN', 'PORTAL_HR', 'COMPANY_USER', 'STUDENT']);
export const userStatus = pgEnum('user_status', ['PENDING_ACTIVATION', 'ACTIVE', 'DEACTIVATED']);
export const oneTimeTokenPurpose = pgEnum('one_time_token_purpose', [
  'STUDENT_REGISTRATION',
  'EMAIL_VERIFICATION',
  'ACCOUNT_ACTIVATION',
  'PASSWORD_RESET',
]);

// Learners (PRD §3.6)
export const learnerType = pgEnum('learner_type', ['ENROLLED', 'PLACEMENT_SUPPORT']);
export const programStatus = pgEnum('program_status', ['ACTIVE', 'COMPLETED']);
export const allowlistStatus = pgEnum('allowlist_status', ['AVAILABLE', 'CLAIMED', 'REVOKED']);
export const importStatus = pgEnum('import_status', ['PROCESSING', 'COMPLETED', 'FAILED']);
export const experienceLevel = pgEnum('experience_level', ['FRESHER', 'EXPERIENCED']);
export const experienceType = pgEnum('experience_type', [
  'FULL_TIME',
  'PART_TIME',
  'CONTRACT',
  'FREELANCE',
  'INTERNSHIP',
  'APPRENTICESHIP',
]);

// Companies (PRD §3.2–3.4)
export const companyStatus = pgEnum('company_status', [
  'PENDING_ADMIN',
  'IN_REVIEW',
  'ACTIVE',
  'REJECTED',
  'SUSPENDED',
]);
export const companyOnboardingRoute = pgEnum('company_onboarding_route', ['INVITE_LINK', 'HILABS_CREATED']);
export const membershipRole = pgEnum('membership_role', ['COMPANY_ADMIN', 'COMPANY_HR']);
export const membershipStatus = pgEnum('membership_status', ['PENDING', 'ACTIVE', 'REJECTED', 'DEACTIVATED']);
export const invitationStatus = pgEnum('invitation_status', ['PENDING', 'ACCEPTED', 'REVOKED']);

// Files (PRD §8.7)
export const filePurpose = pgEnum('file_purpose', ['RESUME', 'PROFILE_PHOTO', 'COMPANY_LOGO', 'ALLOWLIST_CSV']);
export const fileStatus = pgEnum('file_status', ['AWAITING_UPLOAD', 'PENDING', 'READY', 'REJECTED']);
export const virusScanStatus = pgEnum('virus_scan_status', ['PENDING', 'CLEAN', 'INFECTED', 'ERROR']);

// Jobs (PRD §8.9)
export const jobStatus = pgEnum('job_status', ['DRAFT', 'PUBLISHED', 'CLOSED']);
export const employmentType = pgEnum('employment_type', ['FULL_TIME', 'PART_TIME', 'INTERNSHIP', 'CONTRACT']);
export const workMode = pgEnum('work_mode', ['ONSITE', 'REMOTE', 'HYBRID']);
export const salaryPeriod = pgEnum('salary_period', ['HOUR', 'MONTH', 'YEAR']);

// Applications (PRD §5)
export const applicationStage = pgEnum('application_stage', [
  'APPLIED',
  'UNDER_REVIEW',
  'SHORTLISTED',
  'INTERVIEW',
  'OFFERED',
  'HIRED',
  'REJECTED',
  'WITHDRAWN',
]);
export const contactRevealStage = pgEnum('contact_reveal_stage', ['APPLIED', 'SHORTLISTED', 'INTERVIEW', 'OFFERED']);
export const qualificationStatus = pgEnum('qualification_status', ['QUALIFIED', 'NOT_QUALIFIED']);
export const rejectionReason = pgEnum('rejection_reason', [
  'SKILLS_MISMATCH',
  'EXPERIENCE_MISMATCH',
  'POSITION_FILLED',
  'INTERVIEW_NOT_CLEARED',
  'NO_SHOW',
  'OTHER',
]);
export const withdrawalReason = pgEnum('withdrawal_reason', [
  'OFFER_DECLINED',
  'ACCEPTED_OTHER_OFFER',
  'NOT_INTERESTED',
  'OTHER',
]);

// Platform
export const idempotencyState = pgEnum('idempotency_state', ['IN_PROGRESS', 'COMPLETED']);
export const emailCategory = pgEnum('email_category', ['SECURITY', 'NOTIFICATION']);
export const outboxStatus = pgEnum('outbox_status', ['PENDING', 'SENDING', 'SENT', 'FAILED']);

export const OPEN_STAGES = ['APPLIED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'OFFERED'] as const;
export const TERMINAL_STAGES = ['HIRED', 'REJECTED', 'WITHDRAWN'] as const;

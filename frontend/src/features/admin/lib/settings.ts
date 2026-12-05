import type { PlatformSettingKey } from '../types';

/** The editable platform rules, with the backend's allowed ranges. */
export const PLATFORM_SETTINGS: { key: PlatformSettingKey; label: string; hint: string; min: number; max: number }[] = [
  { key: 'applyCompletionThreshold', label: 'Profile % needed to apply', hint: '0–100', min: 0, max: 100 },
  { key: 'talentSearchCompletionThreshold', label: 'Profile % to appear in talent search', hint: 'Not below the apply threshold', min: 0, max: 100 },
  { key: 'hrInvitationTtlDays', label: 'HR invitation valid for (days)', hint: '1–30', min: 1, max: 30 },
  { key: 'companyInvitationTtlDays', label: 'Company invitation valid for (days)', hint: '1–60', min: 1, max: 60 },
  { key: 'maxApplicationsPerStudentPerDay', label: 'Applications per student per day', hint: '1–200', min: 1, max: 200 },
  { key: 'talentProfileViewsPerCompanyPerDay', label: 'Talent profile views per company per day', hint: '10–5,000', min: 10, max: 5000 },
  { key: 'idleSessionTimeoutMinutes', label: 'Idle sign-out (minutes)', hint: '15–120', min: 15, max: 120 },
  { key: 'reapplyCooldownDays', label: 'Reapply cooldown after withdrawing (days)', hint: '0–365', min: 0, max: 365 },
];

/** Override targets and the one field each may change (PRD §8.13). */
export const OVERRIDE_ACTIONS = {
  COMPANY: { action: 'SET_STATUS', key: 'status', values: ['PENDING_ADMIN', 'IN_REVIEW', 'ACTIVE', 'REJECTED', 'SUSPENDED'] },
  APPLICATION: { action: 'SET_STAGE', key: 'stage', values: ['APPLIED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'OFFERED', 'HIRED', 'REJECTED', 'WITHDRAWN'] },
  JOB: { action: 'SET_STATUS', key: 'status', values: ['DRAFT', 'PUBLISHED', 'CLOSED'] },
  MEMBERSHIP: { action: 'SET_ROLE', key: 'role', values: ['COMPANY_ADMIN', 'COMPANY_HR'] },
} as const;

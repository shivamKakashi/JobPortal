import type { QualificationReason } from '../../db/schema';
import { totalExperienceMonths } from '../students/profile-metrics';

/** What an application stores about the student when they apply (PRD §5.1). No phone or date of birth. */
export interface ApplicationSnapshot {
  firstName: string;
  lastName: string;
  headline: string | null;
  bio: string | null;
  location: string | null;
  learnerType: string;
  program: { programId: string; code: string; name: string } | null;
  cohort: string | null;
  batchYear: number | null;
  experienceLevel: 'FRESHER' | 'EXPERIENCED' | null;
  totalExperienceMonths: number;
  profileData: Record<string, unknown>;
  skills: Array<{ skillId: string; name: string }>;
  educations: Array<Record<string, unknown>>;
  experiences: Array<{ type: string; startDate: string; endDate: string | null; isCurrent: boolean } & Record<string, unknown>>;
  projects: Array<Record<string, unknown>>;
  certifications: Array<Record<string, unknown>>;
}

export interface JobRequirements {
  skills: Array<{ skillId: string; name: string; mandatory: boolean }>;
  minExperienceMonths: number;
  countInternships: boolean;
}

/**
 * PRD §5.2: QUALIFIED when the student has every mandatory skill and meets the minimum
 * experience. Informational only: it never blocks applying and students never see it.
 */
export function computeQualification(snap: ApplicationSnapshot, job: JobRequirements) {
  const has = new Set(snap.skills.map((s) => s.skillId));
  const reasons: QualificationReason[] = job.skills
    .filter((s) => s.mandatory && !has.has(s.skillId))
    .map((s) => ({ code: 'MISSING_SKILL' as const, skill: s.name }));
  const months =
    snap.experienceLevel === 'FRESHER' ? 0 : totalExperienceMonths(snap.experiences, { countInternships: job.countInternships });
  if (months < job.minExperienceMonths) {
    reasons.push({ code: 'EXPERIENCE_BELOW_MINIMUM', months, requiredMonths: job.minExperienceMonths });
  }
  return { status: reasons.length ? ('NOT_QUALIFIED' as const) : ('QUALIFIED' as const), reasons };
}

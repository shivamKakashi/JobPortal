import type { LearnerType, ProfileSnapshot } from '@/features/student-profile/types';

/** One card in talent search. Never carries contact details. */
export interface TalentResult {
  studentId: string;
  name: string;
  headline: string | null;
  learnerType: LearnerType;
  program: string | null;
  cohort: string | null;
  batchYear: number | null;
  location: string | null;
  skills: string[];
  totalExperienceMonths: number;
  profileCompletion: number;
  photoUrl: string | null;
}

export interface TalentQuery {
  /** Comma-separated skill ids; results have all of them. */
  skillIds?: string;
  query?: string;
  programId?: string;
  learnerType?: LearnerType;
  batchYear?: string;
  cohort?: string;
  location?: string;
  minTotalExperienceMonths?: string;
  limit?: number;
}

/** A learner's current profile as a company sees it from talent search. */
export interface PublicProfile extends Omit<ProfileSnapshot, 'program'> {
  studentId: string;
  program: { programId: string; code: string; name: string } | null;
  profileCompletion: number;
  profileComplete: boolean;
  photoUrl: string | null;
  currentResumeFileId: string | null;
}

export interface JobInvitationRequest {
  jobId: string;
  message?: string;
}

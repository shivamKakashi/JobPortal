import type { LearnerType, ProfileSnapshot } from '@/features/student-profile/types';

export type Stage = 'APPLIED' | 'UNDER_REVIEW' | 'SHORTLISTED' | 'INTERVIEW' | 'OFFERED' | 'HIRED' | 'REJECTED' | 'WITHDRAWN';
export type RejectionReason = 'SKILLS_MISMATCH' | 'EXPERIENCE_MISMATCH' | 'POSITION_FILLED' | 'INTERVIEW_NOT_CLEARED' | 'NO_SHOW' | 'OTHER';
export type WithdrawalReason = 'OFFER_DECLINED' | 'ACCEPTED_OTHER_OFFER' | 'NOT_INTERESTED' | 'OTHER';

/** An application as the student sees it. */
export interface StudentApplication {
  id: string;
  jobId: string;
  job: { id: string; title: string; companyId: string; companyName: string | null };
  stage: Stage;
  stageLabel: string;
  resumeId: string;
  coverLetter: string | null;
  withdrawalReason: WithdrawalReason | null;
  appliedAt: string;
  updatedAt: string;
  closedAt: string | null;
  history?: { from: Stage | null; to: Stage; at: string; message: string | null }[];
}

export interface ApplyRequest {
  resumeId?: string;
  coverLetter?: string;
}

export interface WithdrawRequest {
  reason: WithdrawalReason;
  note?: string;
}

export interface MyApplicationQuery {
  stage?: Stage;
  limit?: number;
}

/** One row of a job's applicant pipeline. */
export interface PipelineItem {
  id: string;
  stage: Stage;
  qualification: 'QUALIFIED' | 'NOT_QUALIFIED';
  matchScore?: number | null;
  appliedAt: string;
  updatedAt: string;
  student: {
    id: string;
    name: string;
    headline: string | null;
    learnerType: LearnerType;
    program: string | null;
    batchYear: number | null;
    totalExperienceMonths: number;
    photoUrl: string | null;
  };
}

export interface PipelineQuery {
  stage?: Stage;
  qualification?: 'QUALIFIED' | 'NOT_QUALIFIED';
  query?: string;
  sort?: string;
  limit?: number;
}

export interface QualificationReason {
  code: string;
  skill?: string;
  months?: number;
  requiredMonths?: number;
}

export interface StageEvent {
  from: Stage | null;
  to: Stage;
  by: string;
  byName: string | null;
  at: string;
  reasonCode: RejectionReason | null;
  messageToCandidate: string | null;
}

/** An application as a recruiter sees it. */
export interface RecruiterApplication {
  id: string;
  jobId: string;
  studentId: string;
  stage: Stage;
  qualification: { status: 'QUALIFIED' | 'NOT_QUALIFIED'; reasons: QualificationReason[]; computedAt: string };
  matchScore?: number | null;
  matchBreakdown?: Record<string, number> | null;
  snapshot: ProfileSnapshot;
  contact: { email: string; phone: string | null } | null;
  resume: { resumeId: string; fileId: string; filename: string } | null;
  coverLetter: string | null;
  rejectionReason: RejectionReason | null;
  withdrawalReason: WithdrawalReason | null;
  appliedAt: string;
  updatedAt: string;
  history: StageEvent[];
}

export interface StageMove {
  toStage: Stage;
  reasonCode?: RejectionReason;
  messageToCandidate?: string;
  notify: boolean;
}

export interface BulkMoveResult {
  moved: number;
  failed: number;
}

export interface Note {
  noteId: string;
  body: string;
  authorUserId: string;
  authorName: string | null;
  createdAt: string;
  updatedAt: string;
}

/** One row of the company-wide applicant list (PRD v4.1 §8.11a): a pipeline row plus its job. */
export interface CompanyApplicationItem extends PipelineItem {
  jobId: string;
  job: { id: string; title: string };
}

export interface CompanyApplicationsQuery {
  /** Repeatable: any of these stages. */
  stage?: Stage[];
  jobId?: string;
  qualification?: 'QUALIFIED' | 'NOT_QUALIFIED';
  query?: string;
  /** updatedAt lists the most recently moved first (Interview tracking). */
  sort?: 'appliedAt' | 'updatedAt';
  limit?: number;
}

/** GET /companies/{c}/applications/stage-counts */
export interface StageCounts {
  jobId: string | null;
  counts: Record<Stage, number>;
  total: number;
}

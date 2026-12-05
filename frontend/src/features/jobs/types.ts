import type { Stage } from '@/features/applications/types';
import type { LearnerType } from '@/features/student-profile/types';

export type JobStatus = 'DRAFT' | 'PUBLISHED' | 'CLOSED';
export type EmploymentType = 'FULL_TIME' | 'PART_TIME' | 'INTERNSHIP' | 'CONTRACT';
export type WorkMode = 'ONSITE' | 'REMOTE' | 'HYBRID';

export interface Salary {
  min: string | null;
  max: string | null;
  currency: string;
  period: 'HOUR' | 'MONTH' | 'YEAR' | null;
  visible: boolean;
}

export interface JobCompanyRef {
  id: string;
  name: string;
  logoUrl: string | null;
  domainVerified: boolean;
}

/** One row of GET /jobs (student side). */
export interface JobSummary {
  id: string;
  title: string;
  company: JobCompanyRef;
  workMode: WorkMode;
  employmentType: EmploymentType;
  locations: string[];
  salary: Salary | null;
  applicationDeadline: string;
  publishedAt?: string;
  saved?: boolean;
  applied?: boolean;
  open?: boolean;
  savedAt?: string;
}

export interface JobSkill {
  skillId: string;
  name: string;
  mandatory: boolean;
}

/** GET /jobs/{jobId} */
export interface JobDetail extends JobSummary {
  description: string;
  openings: number;
  skills: JobSkill[];
  minExperienceMonths: number;
  application?: { applicationId: string; stage: Stage } | null;
}

export interface Eligibility {
  batchYears: number[];
  programIds: string[];
  learnerTypes: LearnerType[];
}

/** A job as its company sees it: GET /companies/{c}/jobs[/{jobId}] */
export interface CompanyJob {
  id: string;
  companyId: string;
  title: string;
  description: string;
  employmentType: EmploymentType;
  workMode: WorkMode;
  locations: string[];
  openings: number;
  salary: Salary | null;
  skills: JobSkill[];
  minExperienceMonths: number;
  countInternships: boolean;
  eligibility: Eligibility;
  applicationDeadline: string;
  status: JobStatus;
  publishedAt: string | null;
  closedAt: string | null;
  closedReason: string | null;
  createdAt: string;
  updatedAt: string;
  applicationCounts?: { total: number; open: number; new: number };
}

/** Body of POST /companies/{c}/jobs and PATCH …/{jobId} (PRD §8.9). */
export interface JobDraft {
  title: string;
  description: string;
  employmentType: EmploymentType;
  workMode: WorkMode;
  locations: string[];
  openings: number;
  salary: { min: string | null; max: string | null; currency: string; period: 'HOUR' | 'MONTH' | 'YEAR' | null; visible: boolean } | null;
  skills: { skillId: string; mandatory: boolean }[];
  minExperienceMonths: number;
  countInternships: boolean;
  eligibility: Eligibility;
  applicationDeadline: string;
}

/** GET /jobs query (filters live in the screen's state). */
export interface JobSearchQuery {
  query?: string;
  workMode?: string;
  employmentType?: string;
  location?: string;
  /** Comma-separated skill ids. */
  skillIds?: string;
  sort?: 'recent' | 'deadline';
  limit?: number;
}

export interface CompanyJobQuery {
  status?: JobStatus;
  limit?: number;
}

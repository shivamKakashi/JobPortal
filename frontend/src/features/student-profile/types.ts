import type { Stage } from '@/features/applications/types';
import type { Program, Skill } from '@/features/catalog/types';
import type { EmploymentType, WorkMode } from '@/features/jobs/types';

export type LearnerType = 'ENROLLED' | 'PLACEMENT_SUPPORT';
export type ExperienceType = 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'FREELANCE' | 'INTERNSHIP' | 'APPRENTICESHIP';
export type ExperienceLevel = 'FRESHER' | 'EXPERIENCED';
export type CompletionLabel = 'INCOMPLETE' | 'READY_TO_APPLY' | 'PLACEMENT_READY' | 'COMPLETE';

export interface ProfileLinks {
  githubUrl?: string;
  linkedinUrl?: string;
  portfolioUrl?: string;
}

export interface StudentProfile {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  headline: string | null;
  bio: string | null;
  location: string | null;
  dateOfBirth: string | null;
  profilePhotoFileId: string | null;
  profileData: ProfileLinks;
  experienceLevel: ExperienceLevel | null;
  discoverable: boolean;
  learnerType: LearnerType;
  program: Program | null;
  cohort: string | null;
  batchYear: number | null;
  totalExperienceMonths: number;
  currentResumeId: string | null;
  profileCompletion: number;
  completionLabel: CompletionLabel;
  profileComplete: boolean;
  updatedAt: string;
}

/** PATCH /students/me/profile. Send only what changed; null clears an optional field. */
export interface StudentProfileUpdate {
  firstName?: string;
  lastName?: string;
  phone?: string | null;
  headline?: string | null;
  bio?: string | null;
  location?: string | null;
  dateOfBirth?: string | null;
  profileData?: ProfileLinks;
  experienceLevel?: ExperienceLevel | null;
  discoverable?: boolean;
  profilePhotoFileId?: string;
}

export interface CompletionSection {
  key: 'personal' | 'education' | 'experience' | 'projects' | 'skills' | 'resume' | 'photo';
  weight: number;
  earned: number;
  complete: boolean;
  via?: string;
  missing?: string[];
}

export interface Completion {
  percentage: number;
  label: CompletionLabel;
  thresholds: { apply: number; talentSearch: number };
  sections: CompletionSection[];
}

export interface Education {
  id: string;
  institution: string;
  degree: string | null;
  fieldOfStudy: string | null;
  startDate: string;
  endDate: string | null;
  grade: string | null;
  description: string | null;
}

export interface Experience {
  id: string;
  companyName: string;
  title: string;
  type: ExperienceType;
  location: string | null;
  startDate: string;
  endDate: string | null;
  isCurrent: boolean;
  description: string | null;
}

export interface Project {
  id: string;
  title: string;
  description: string | null;
  url: string | null;
  repoUrl: string | null;
  technologies: string[];
  startDate: string | null;
  endDate: string | null;
}

export interface Certification {
  id: string;
  name: string;
  issuer: string | null;
  issueDate: string | null;
  expiryDate: string | null;
  credentialId: string | null;
  credentialUrl: string | null;
}

/** The profile's child records. Each is a plain list with add/edit/delete and no ETag (PRD §6.5). */
export type CollectionKind = 'educations' | 'experiences' | 'projects' | 'certifications';
export type CollectionRecord = { id: string } & Record<string, unknown>;

export interface Resume {
  resumeId: string;
  label: string | null;
  fileId: string;
  filename: string;
  fileStatus: 'AWAITING_UPLOAD' | 'PENDING' | 'READY' | 'REJECTED';
  virusScanStatus: 'PENDING' | 'CLEAN' | 'INFECTED' | 'ERROR';
  current: boolean;
  createdAt: string;
}

/** RESUME_IN_USE error body: the open applications still using the resume. */
export interface ResumeInUseApplication {
  applicationId: string;
  jobTitle: string;
  companyName: string;
  stage: Stage;
}

export interface ParsedResume {
  resumeId: string;
  status: string;
  parsedAt: string | null;
  wordCount: number;
  emails: string[];
  phones: string[];
  links: string[];
  skills: Skill[];
  sections: string[];
  textPreview: string;
}

export interface Preferences {
  preferredLocations: string[];
  workModes: WorkMode[];
  employmentTypes: EmploymentType[];
  expectedSalaryMin: number | null;
  expectedSalaryCurrency: string;
  availableFrom: string | null;
  openToRelocate: boolean;
}

/** A frozen copy of the profile, stored with each application. Also the base of talent profiles. */
export interface ProfileSnapshot {
  firstName: string;
  lastName: string;
  headline: string | null;
  bio: string | null;
  location: string | null;
  learnerType: LearnerType;
  program: { programId: string; code: string; name: string } | null;
  cohort: string | null;
  batchYear: number | null;
  experienceLevel: ExperienceLevel | null;
  totalExperienceMonths: number;
  profileData: ProfileLinks;
  skills: Skill[];
  educations: Education[];
  experiences: Experience[];
  projects: Project[];
  certifications: Certification[];
}

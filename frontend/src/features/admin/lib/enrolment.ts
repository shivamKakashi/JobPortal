import type { LearnerType } from '@/features/student-profile/types';
import type { Enrolment } from '../types';

/** The enrolment fields as typed into the form; every value is a string. */
export interface EnrolmentDraft {
  learnerType: LearnerType | '';
  programCode: string;
  cohort: string;
  batchYear: string;
}

export const EMPTY_ENROLMENT: EnrolmentDraft = { learnerType: '', programCode: '', cohort: '', batchYear: '' };

/** Leaves out empty fields, and the program for placement-support learners (they have none). */
export function toEnrolment(d: EnrolmentDraft): Enrolment {
  return {
    ...(d.learnerType ? { learnerType: d.learnerType } : {}),
    ...(d.programCode && d.learnerType !== 'PLACEMENT_SUPPORT' ? { programCode: d.programCode } : {}),
    ...(d.cohort.trim() ? { cohort: d.cohort.trim() } : {}),
    ...(d.batchYear ? { batchYear: Number(d.batchYear) } : {}),
  };
}

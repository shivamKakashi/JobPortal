import type { Tone } from '@/components/ui/badge';
import type { RejectionReason, Stage, WithdrawalReason } from '../types';

export const STAGES: Stage[] = ['APPLIED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'OFFERED', 'HIRED', 'REJECTED', 'WITHDRAWN'];
export const FORWARD_STAGES: Stage[] = ['APPLIED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'OFFERED', 'HIRED'];
export const TERMINAL: Stage[] = ['HIRED', 'REJECTED', 'WITHDRAWN'];

export const STAGE_TONE: Record<Stage, Tone> = {
  APPLIED: 'neutral',
  UNDER_REVIEW: 'blue',
  SHORTLISTED: 'blue',
  INTERVIEW: 'amber',
  OFFERED: 'green',
  HIRED: 'dark',
  REJECTED: 'red',
  WITHDRAWN: 'neutral',
};

/** Stages a recruiter may move to from `stage`: any later forward step, or REJECTED. */
export function nextStages(stage: Stage): Stage[] {
  if (TERMINAL.includes(stage)) return [];
  const i = FORWARD_STAGES.indexOf(stage);
  return [...FORWARD_STAGES.slice(i + 1), 'REJECTED'];
}

export const REJECT_REASONS: RejectionReason[] = ['SKILLS_MISMATCH', 'EXPERIENCE_MISMATCH', 'POSITION_FILLED', 'INTERVIEW_NOT_CLEARED', 'NO_SHOW', 'OTHER'];

export const WITHDRAWAL_REASONS: { value: WithdrawalReason; text: string }[] = [
  { value: 'ACCEPTED_OTHER_OFFER', text: 'I accepted another offer' },
  { value: 'NOT_INTERESTED', text: 'I am no longer interested' },
  { value: 'OFFER_DECLINED', text: 'I am declining the offer' },
  { value: 'OTHER', text: 'Other' },
];

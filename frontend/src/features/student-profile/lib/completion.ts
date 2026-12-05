import type { Tone } from '@/components/ui/badge';
import type { CompletionLabel, CompletionSection } from '../types';

export const COMPLETION_LABEL: Record<CompletionLabel, { text: string; tone: Tone }> = {
  INCOMPLETE: { text: 'Incomplete', tone: 'neutral' },
  READY_TO_APPLY: { text: 'Ready to apply', tone: 'blue' },
  PLACEMENT_READY: { text: 'Placement ready', tone: 'green' },
  COMPLETE: { text: 'Profile complete', tone: 'dark' },
};

export const SECTION_NAME: Record<CompletionSection['key'], string> = {
  personal: 'Personal details',
  education: 'Education',
  experience: 'Experience',
  projects: 'Projects',
  skills: 'Skills',
  resume: 'Resume',
  photo: 'Profile photo',
};

/** The profile tab where each scored section is filled in. */
export const SECTION_TAB: Record<CompletionSection['key'], ProfileTab> = {
  personal: 'details',
  education: 'education',
  experience: 'experience',
  projects: 'projects',
  skills: 'skills',
  resume: 'resumes',
  photo: 'details',
};

export const PROFILE_TABS = [
  { value: 'details', label: 'Details' },
  { value: 'education', label: 'Education' },
  { value: 'experience', label: 'Experience' },
  { value: 'projects', label: 'Projects' },
  { value: 'skills', label: 'Skills' },
  { value: 'resumes', label: 'Resumes' },
  { value: 'certifications', label: 'Certifications' },
  { value: 'preferences', label: 'Job preferences' },
] as const;
export type ProfileTab = (typeof PROFILE_TABS)[number]['value'];

/** The sentence under the score: what the next threshold unlocks. */
export function nextGoal(percentage: number, thresholds: { apply: number; talentSearch: number }) {
  if (percentage < thresholds.apply) return `Reach ${thresholds.apply}% to start applying.`;
  if (percentage < thresholds.talentSearch) return `Reach ${thresholds.talentSearch}% to appear in recruiter talent search.`;
  if (percentage < 100) return 'Reach 100% for the Profile Complete badge.';
  return 'Your profile is complete.';
}

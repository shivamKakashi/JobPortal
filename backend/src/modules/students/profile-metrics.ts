import type {
  files,
  studentEducations,
  studentExperiences,
  studentProfiles,
  studentProjects,
} from '../../db/schema';

type Profile = typeof studentProfiles.$inferSelect;
type Education = typeof studentEducations.$inferSelect;
type Experience = typeof studentExperiences.$inferSelect;
type Project = typeof studentProjects.$inferSelect;
type FileRow = typeof files.$inferSelect;

export interface ProfileBundle {
  profile: Profile;
  educations: Education[];
  experiences: Experience[];
  projects: Project[];
  skills: Array<{ skillId: string; name: string }>;
  resumeFile: FileRow | null;
  photoFile: FileRow | null;
}

export interface CompletionSection {
  key: 'personal' | 'education' | 'experience' | 'projects' | 'skills' | 'resume' | 'photo';
  weight: number;
  earned: number;
  complete: boolean;
  via?: 'FRESHER' | 'EXPERIENCED';
  missing?: string[];
}

export type CompletionLabel = 'INCOMPLETE' | 'READY_TO_APPLY' | 'PLACEMENT_READY' | 'COMPLETE';

export interface Completion {
  percentage: number;
  label: CompletionLabel;
  thresholds: { apply: number; talentSearch: number };
  sections: CompletionSection[];
}

const usable = (f: FileRow | null) => !!f && f.status === 'READY' && f.virusScanStatus === 'CLEAN' && !f.deletedAt;
const filled = (v: string | null | undefined) => typeof v === 'string' && v.trim() !== '';

/** PRD §4: weighted score out of 100, computed on every read, rounded down. */
export function computeCompletion(b: ProfileBundle, thresholds: { apply: number; talentSearch: number }): Completion {
  const p = b.profile;
  const personalFields: Array<[string, string | null]> = [
    ['first name', p.firstName],
    ['last name', p.lastName],
    ['phone', p.phone],
    ['headline', p.headline],
    ['bio', p.bio],
    ['location', p.location],
  ];
  const missingPersonal = personalFields.filter(([, v]) => !filled(v)).map(([k]) => `Add your ${k}`);
  const personalEarned = (personalFields.length - missingPersonal.length) * 2.5;

  const hasEducation = b.educations.some((e) => filled(e.institution) && !!e.startDate);
  const experienceDone =
    p.experienceLevel === 'FRESHER' || (p.experienceLevel === 'EXPERIENCED' && b.experiences.length > 0);
  const hasProject = b.projects.some((x) => filled(x.title) && filled(x.description));
  const skillCount = Math.min(b.skills.length, 5);
  const resumeDone = usable(b.resumeFile);
  const photoDone = usable(b.photoFile);

  const sections: CompletionSection[] = [
    section('personal', 15, personalEarned, missingPersonal),
    section('education', 20, hasEducation ? 20 : 0, hasEducation ? [] : ['Add at least 1 education entry']),
    {
      ...section(
        'experience',
        20,
        experienceDone ? 20 : 0,
        experienceDone
          ? []
          : [p.experienceLevel === 'EXPERIENCED' ? 'Add at least 1 experience entry' : 'Choose fresher or experienced'],
      ),
      ...(experienceDone ? { via: p.experienceLevel! } : {}),
    },
    section('projects', 15, hasProject ? 15 : 0, hasProject ? [] : ['Add at least 1 project with a description']),
    section('skills', 15, skillCount * 3, skillCount >= 5 ? [] : [`Add ${5 - skillCount} more skill${5 - skillCount === 1 ? '' : 's'}`]),
    section('resume', 10, resumeDone ? 10 : 0, resumeDone ? [] : ['Upload a resume and make it current']),
    section('photo', 5, photoDone ? 5 : 0, photoDone ? [] : ['Add a profile photo']),
  ];
  const percentage = Math.floor(sections.reduce((n, s) => n + s.earned, 0));
  return { percentage, label: labelFor(percentage, thresholds), thresholds, sections };
}

function section(key: CompletionSection['key'], weight: number, earned: number, missing: string[]): CompletionSection {
  return { key, weight, earned, complete: earned >= weight, ...(missing.length ? { missing } : {}) };
}

export function labelFor(pct: number, t: { apply: number; talentSearch: number }): CompletionLabel {
  if (pct >= 100) return 'COMPLETE';
  if (pct >= t.talentSearch) return 'PLACEMENT_READY';
  if (pct >= t.apply) return 'READY_TO_APPLY';
  return 'INCOMPLETE';
}

const DAY = 86_400_000;
const EXCLUDED_BY_DEFAULT = new Set(['INTERNSHIP', 'APPRENTICESHIP']);

/**
 * PRD §4.2: months of experience from the entries, merging overlaps so concurrent jobs count
 * once, a current role counting up to today, internships excluded unless asked for.
 */
export function totalExperienceMonths(
  experiences: Array<{ type: string; startDate: string; endDate: string | null; isCurrent: boolean }>,
  opts: { countInternships?: boolean; today?: Date } = {},
): number {
  const today = opts.today ?? new Date();
  const ranges = experiences
    .filter((e) => opts.countInternships || !EXCLUDED_BY_DEFAULT.has(e.type))
    .map((e) => {
      const start = Date.parse(e.startDate);
      const end = e.isCurrent || !e.endDate ? today.getTime() : Date.parse(e.endDate) + DAY;
      return [start, Math.min(end, today.getTime() + DAY)] as const;
    })
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0]);

  let total = 0;
  let cur: [number, number] | null = null;
  for (const [s, e] of ranges) {
    if (!cur || s > cur[1]) {
      if (cur) total += cur[1] - cur[0];
      cur = [s, e];
    } else cur[1] = Math.max(cur[1], e);
  }
  if (cur) total += cur[1] - cur[0];
  return Math.floor(total / DAY / 30.4375);
}

/** Months used for job matching: a fresher counts as 0 even with internship entries (PRD §4.2). */
export function matchingExperienceMonths(b: ProfileBundle, countInternships: boolean): number {
  if (b.profile.experienceLevel === 'FRESHER') return 0;
  return totalExperienceMonths(b.experiences, { countInternships });
}

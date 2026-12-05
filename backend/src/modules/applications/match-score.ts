import { totalExperienceMonths } from '../students/profile-metrics';
import type { ApplicationSnapshot } from '../jobs/qualification';

const STOP = new Set(
  'a an and are as at be by for from has have in is it of on or our the to we with you your will this that job role team work using use'.split(' '),
);

export function keywords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9+#. ]+/g, ' ')
      .split(/\s+/)
      .map((w) => w.replace(/^\.+|\.+$/g, ''))
      .filter((w) => w.length > 1 && !STOP.has(w)),
  );
}

export interface MatchInput {
  job: { title: string; description: string; skills: Array<{ skillId: string; name: string; mandatory: boolean }>; minExperienceMonths: number; countInternships: boolean };
  snapshot: ApplicationSnapshot;
  /** Extracted resume text when parsing is on; falls back to the snapshot's own text. */
  resumeText?: string | null;
}

/**
 * PRD §10.2 (P2) match score out of 100: skills 45, experience 20, resume relevance 25,
 * projects 10. Deterministic keyword matching, so recruiters can see why a score is what it is.
 */
export function matchScore({ job, snapshot, resumeText }: MatchInput): { score: number; breakdown: Record<string, number> } {
  const studentSkills = new Set(snapshot.skills.map((s) => s.skillId));
  const weightOf = (s: { mandatory: boolean }) => (s.mandatory ? 2 : 1);
  const totalWeight = job.skills.reduce((n, s) => n + weightOf(s), 0);
  const matchedWeight = job.skills.filter((s) => studentSkills.has(s.skillId)).reduce((n, s) => n + weightOf(s), 0);
  const skills = totalWeight ? (45 * matchedWeight) / totalWeight : 45;

  const months =
    snapshot.experienceLevel === 'FRESHER' ? 0 : totalExperienceMonths(snapshot.experiences, { countInternships: job.countInternships });
  const experience = job.minExperienceMonths <= 0 ? 20 : 20 * Math.min(1, months / job.minExperienceMonths);

  const jobWords = keywords(`${job.title} ${job.description} ${job.skills.map((s) => s.name).join(' ')}`);
  const fallback = [
    snapshot.headline,
    snapshot.bio,
    ...snapshot.experiences.map((e) => `${e.title ?? ''} ${e.description ?? ''}`),
    ...snapshot.projects.map((p) => `${p.title ?? ''} ${p.description ?? ''} ${((p.technologies as string[]) ?? []).join(' ')}`),
    snapshot.skills.map((s) => s.name).join(' '),
  ].join(' ');
  const resumeWords = keywords(resumeText || fallback);
  const overlap = [...jobWords].filter((w) => resumeWords.has(w)).length;
  const resume = jobWords.size ? 25 * Math.min(1, overlap / Math.min(jobWords.size, 25)) : 0;

  const skillNames = new Set(job.skills.map((s) => s.name.toLowerCase()));
  const projectHits = snapshot.projects.filter((p) => {
    const words = keywords(`${p.title ?? ''} ${p.description ?? ''} ${((p.technologies as string[]) ?? []).join(' ')}`);
    return [...skillNames].some((n) => words.has(n) || [...keywords(n)].every((w) => words.has(w)));
  }).length;
  const projects = 10 * Math.min(1, projectHits / 2);

  const breakdown = { skills: Math.round(skills), experience: Math.round(experience), resume: Math.round(resume), projects: Math.round(projects) };
  return { score: Math.min(100, breakdown.skills + breakdown.experience + breakdown.resume + breakdown.projects), breakdown };
}

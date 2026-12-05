import type { Tone } from '@/components/ui/badge';
import type { EmploymentType, JobStatus, Salary, WorkMode } from '../types';

export const EMPLOYMENT_TYPES: EmploymentType[] = ['FULL_TIME', 'PART_TIME', 'INTERNSHIP', 'CONTRACT'];
export const WORK_MODES: WorkMode[] = ['ONSITE', 'REMOTE', 'HYBRID'];

export const JOB_STATUS_TONE: Record<JobStatus, Tone> = { DRAFT: 'neutral', PUBLISHED: 'green', CLOSED: 'dark' };

const money = (v: string | null, currency: string) =>
  v == null ? null : Number(v).toLocaleString('en-IN', { style: 'currency', currency, maximumFractionDigits: 0 });

/** "₹6,00,000 – ₹9,00,000 / year", or null when the salary is hidden or not set. */
export function salaryText(s: Salary | null | undefined) {
  if (!s || !s.visible || (s.min == null && s.max == null)) return null;
  const range = [money(s.min, s.currency), money(s.max, s.currency)].filter(Boolean).join(' – ');
  const per = s.period ? ` / ${s.period.toLowerCase()}` : '';
  return `${range}${per}`;
}

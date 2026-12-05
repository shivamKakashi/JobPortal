import { Briefcase, CalendarClock, MapPin, Wallet } from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import { daysUntil, deadlineText, label } from '@/lib/utils/format';
import { salaryText } from '../lib/options';
import type { JobSummary } from '../types';

/** Location, job type, salary and deadline in one line. */
export function JobMeta({ job }: { job: Pick<JobSummary, 'locations' | 'workMode' | 'employmentType' | 'salary' | 'applicationDeadline'> }) {
  const salary = salaryText(job.salary);
  const d = daysUntil(job.applicationDeadline);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-muted">
      <span className="inline-flex items-center gap-1.5">
        <MapPin className="size-3.5" />
        {job.locations.length ? job.locations.join(', ') : 'Location flexible'} · {label(job.workMode)}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Briefcase className="size-3.5" />
        {label(job.employmentType)}
      </span>
      {salary && (
        <span className="inline-flex items-center gap-1.5">
          <Wallet className="size-3.5" />
          {salary}
        </span>
      )}
      <span className={cn('inline-flex items-center gap-1.5', d <= 3 && d >= 0 && 'font-medium text-warning')}>
        <CalendarClock className="size-3.5" />
        {deadlineText(job.applicationDeadline)}
      </span>
    </div>
  );
}

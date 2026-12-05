import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { routes } from '@/config/routes';
import { StageBadge } from '@/features/applications/components/stage-badge';
import type { Stage } from '@/features/applications/types';
import type { JobSummary } from '../types';
import { CompanyMark } from './company-mark';
import { JobMeta } from './job-meta';
import { SaveButton } from './save-button';

/** A job in a list, linking to its detail page. Shows the save button when `job.saved` is known. */
export function JobCard({ job, stage }: { job: JobSummary; stage?: Stage }) {
  return (
    <Link href={routes.student.job(job.id)} className="group block">
      <Card className="flex gap-4 p-5 transition-shadow group-hover:border-ink/25 group-hover:shadow-sm">
        <CompanyMark name={job.company.name} verified={job.company.domainVerified} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="truncate text-[15px] font-semibold text-ink group-hover:text-brand">{job.title}</h3>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
                {job.company.name}
                {job.company.domainVerified && <Badge tone="blue">Verified</Badge>}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {stage ? <StageBadge stage={stage} /> : job.applied ? <Badge tone="green">Applied</Badge> : null}
              {job.saved !== undefined && <SaveButton jobId={job.id} saved={job.saved} />}
            </div>
          </div>
          <div className="mt-3">
            <JobMeta job={job} />
          </div>
        </div>
      </Card>
    </Link>
  );
}

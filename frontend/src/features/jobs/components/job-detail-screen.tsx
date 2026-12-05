'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { CheckCircle2, ChevronLeft, Users } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { PageLoader } from '@/components/ui/spinner';
import { routes } from '@/config/routes';
import { StageBadge } from '@/features/applications/components/stage-badge';
import { useProfileCompletion } from '@/features/student-profile/queries';
import { experienceText, formatDate, formatDateTime } from '@/lib/utils/format';
import { useJob } from '../queries';
import { CompanyMark } from './company-mark';
import { JobMeta } from './job-meta';
import { SaveButton } from './save-button';

/** /jobs/[jobId]: the job, the apply button (or the application's stage) and the save toggle. */
export function JobDetailScreen() {
  const { jobId } = useParams<{ jobId: string }>();
  const job = useJob(jobId);
  const completion = useProfileCompletion();
  const [now] = useState(() => Date.now());

  if (job.isLoading) return <PageLoader />;
  if (job.error || !job.data) {
    return (
      <>
        <PageHeader title="Job not available" back={{ href: routes.student.jobs, label: 'Jobs' }} />
        <Alert tone="warning">This job is closed, was removed, or is not open to your program or batch.</Alert>
      </>
    );
  }
  const j = job.data.data;
  const c = completion.data?.data;
  const canApply = !c || c.percentage >= c.thresholds.apply;
  const closed = new Date(j.applicationDeadline).getTime() < now;
  const application = j.application;

  return (
    <>
      <Link href={routes.student.jobs} className="mb-4 inline-flex items-center gap-1 text-[13px] text-muted hover:text-ink">
        <ChevronLeft className="size-4" /> All jobs
      </Link>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          <Card accent className="p-6">
            <div className="flex items-start gap-4">
              <CompanyMark name={j.company.name} verified={j.company.domainVerified} size="lg" />
              <div className="min-w-0 flex-1">
                <h1 className="text-2xl font-bold text-ink">{j.title}</h1>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
                  {j.company.name}
                  {j.company.domainVerified && <Badge tone="blue">Verified company</Badge>}
                </div>
              </div>
            </div>
            <div className="mt-5">
              <JobMeta job={j} />
            </div>
          </Card>

          <Card>
            <CardHeader title="About the role" />
            <div className="px-5 py-5 text-sm leading-relaxed whitespace-pre-line text-ink/90">{j.description}</div>
          </Card>

          <Card>
            <CardHeader title="Skills" description="Mandatory skills are what recruiters check first." />
            <div className="flex flex-wrap gap-2 px-5 py-5">
              {j.skills.map((s) => (
                <span
                  key={s.skillId}
                  className={s.mandatory ? 'rounded-sm bg-navy px-2.5 py-1 text-[13px] font-medium text-white' : 'rounded-sm bg-brand-50 px-2.5 py-1 text-[13px] font-medium text-brand-700'}
                >
                  {s.name}
                  {s.mandatory && <span className="ml-1.5 text-[10px] tracking-wide text-brand uppercase">Required</span>}
                </span>
              ))}
            </div>
          </Card>
        </div>

        <aside className="space-y-4">
          <Card className="p-5">
            {application ? (
              <>
                <div className="flex items-center gap-2 text-sm font-semibold text-success">
                  <CheckCircle2 className="size-4" /> You applied
                </div>
                <div className="mt-3 flex items-center gap-2 text-sm">
                  Current stage <StageBadge stage={application.stage} />
                </div>
                <Button href={routes.student.application(application.applicationId)} variant="dark" className="mt-4 w-full">
                  Track application
                </Button>
              </>
            ) : (
              <>
                <div className="text-sm text-muted">Apply before</div>
                <div className="text-lg font-bold">{formatDateTime(j.applicationDeadline)}</div>
                {!canApply && c && (
                  <Alert tone="warning" className="mt-4" title={`Profile at ${c.percentage}%`}>
                    You need {c.thresholds.apply}% to apply.{' '}
                    <Link href={routes.student.profile} className="font-medium text-brand underline">
                      Complete your profile
                    </Link>
                  </Alert>
                )}
                <Button className="mt-4 w-full" size="lg" disabled={!canApply || closed} href={canApply && !closed ? routes.student.apply(j.id) : undefined}>
                  {closed ? 'Applications closed' : 'Apply now'}
                </Button>
              </>
            )}
            <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-sm text-muted">
              Save for later
              <SaveButton jobId={j.id} saved={!!j.saved} />
            </div>
          </Card>

          <Card className="p-5">
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted">Openings</dt>
                <dd className="inline-flex items-center gap-1.5 font-medium">
                  <Users className="size-4 text-muted" />
                  {j.openings}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted">Experience</dt>
                <dd className="font-medium">{j.minExperienceMonths ? `${experienceText(j.minExperienceMonths)}+` : 'Freshers welcome'}</dd>
              </div>
              {j.publishedAt && (
                <div className="flex justify-between gap-4">
                  <dt className="text-muted">Posted</dt>
                  <dd className="font-medium">{formatDate(j.publishedAt)}</dd>
                </div>
              )}
            </dl>
          </Card>
        </aside>
      </div>

    </>
  );
}


'use client';

import Link from 'next/link';
import { ArrowRight, Bookmark, ClipboardList, Search } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Stat } from '@/components/ui/metric-card';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { routes } from '@/config/routes';
import { StageBadge } from '@/features/applications/components/stage-badge';
import { TERMINAL } from '@/features/applications/lib/stages';
import { useMyApplications } from '@/features/applications/queries';
import { useSession } from '@/features/auth/components/auth-provider';
import { JobCard } from '@/features/jobs/components/job-card';
import { useLatestJobs, useSavedJobs } from '@/features/jobs/queries';
import { timeAgo } from '@/lib/utils/format';
import { useProfileCompletion } from '../queries';
import { CompletionCard } from './completion-card';

/** /dashboard: the student home: score, applications, saved jobs and the newest openings. */
export function StudentDashboardScreen() {
  const { me } = useSession();
  const completion = useProfileCompletion();
  const apps = useMyApplications({ limit: 50 });
  const saved = useSavedJobs();
  const jobs = useLatestJobs({ limit: 5, sort: 'recent' });

  const applications = apps.data?.data ?? [];
  const open = applications.filter((a) => !TERMINAL.includes(a.stage));
  const firstName = me?.name.split(' ')[0];

  return (
    <>
      <PageHeader
        eyebrow="Student dashboard"
        title={`Hello, ${firstName}`}
        description="Your profile, applications and the newest openings from HiLabs partners."
        actions={
          <Button href={routes.student.jobs}>
            <Search className="size-4" /> Find jobs
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label="Open applications" value={apps.isLoading ? '–' : open.length} accent />
            <Stat label="All applications" value={apps.isLoading ? '–' : applications.length} />
            <Stat label="Saved jobs" value={saved.isLoading ? '–' : (saved.data?.data.length ?? 0)} />
          </div>

          <Card>
            <CardHeader
              title="My applications"
              actions={
                <Link href={routes.student.applications} className="text-sm font-medium text-brand hover:underline">
                  View all
                </Link>
              }
            />
            {apps.isLoading ? (
              <PageLoader />
            ) : applications.length === 0 ? (
              <EmptyState icon={<ClipboardList className="size-5" />} title="No applications yet" action={<Button href={routes.student.jobs} size="sm">Browse jobs</Button>}>
                Applications you send appear here with their current stage.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {applications.slice(0, 5).map((a) => (
                  <li key={a.id}>
                    <Link href={routes.student.application(a.id)} className="flex items-center gap-4 px-5 py-3.5 hover:bg-paper/70">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-ink">{a.job.title}</div>
                        <div className="text-xs text-muted">
                          {a.job.companyName ?? 'Company'} · updated {timeAgo(a.updatedAt)}
                        </div>
                      </div>
                      <StageBadge stage={a.stage} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[15px] font-semibold">Newest openings</h2>
              <Link href={routes.student.jobs} className="inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline">
                All jobs <ArrowRight className="size-4" />
              </Link>
            </div>
            <ErrorAlert error={jobs.error} />
            <div className="space-y-3">
              {jobs.data?.data.map((j) => <JobCard key={j.id} job={j} />)}
              {jobs.data && jobs.data.data.length === 0 && (
                <Card>
                  <EmptyState icon={<Search className="size-5" />} title="No open jobs right now">
                    New roles from HiLabs partners will show up here.
                  </EmptyState>
                </Card>
              )}
            </div>
          </section>
        </div>

        <aside className="space-y-6">
          {completion.data ? <CompletionCard completion={completion.data.data} compact /> : <Card className="p-5"><PageLoader /></Card>}
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-sm bg-brand-50 text-brand">
                <Bookmark className="size-4" />
              </span>
              <div>
                <div className="text-sm font-semibold">Saved jobs</div>
                <div className="text-xs text-muted">We remind you 48 hours before they close.</div>
              </div>
            </div>
            <Button href={routes.student.saved} variant="outline" size="sm" className="mt-4 w-full">
              Open saved jobs
            </Button>
          </Card>
        </aside>
      </div>
    </>
  );
}

'use client';

import { CalendarCheck } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { LoadMore } from '@/components/ui/load-more';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { env } from '@/config/env';
import { routes } from '@/config/routes';
import { timeAgo } from '@/lib/utils/format';
import { useMyApplicationPages } from '../queries';

/**
 * /interviews (Figma "Interview tracking", student): applications at the Interview stage.
 * Dates, times and joining details come from the recruiter outside the portal.
 */
export function StudentInterviewsScreen() {
  const list = useMyApplicationPages({ stage: 'INTERVIEW' });
  return (
    <>
      <PageHeader eyebrow="My workspace / Interviews" title="Interviews" description="Applications at the interview stage. Scheduling happens outside this portal." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          <ErrorAlert error={list.error} />
          {list.isLoading ? (
            <PageLoader />
          ) : !list.items.length ? (
            <Card className="p-5">
              <EmptyState icon={<CalendarCheck className="size-6" />} title="No interviews yet" action={<Button href={routes.student.applications}>My applications</Button>}>
                When a company moves one of your applications to Interview, it appears here.
              </EmptyState>
            </Card>
          ) : (
            list.items.map((a) => (
              <Card key={a.id} className="p-5">
                <h2 className="text-lg font-semibold text-ink">{a.job.title}</h2>
                <p className="mt-0.5 text-sm text-muted">{a.job.companyName ?? 'Company'} · Interview stage</p>
                <p className="mt-3 text-sm text-ink">Stage updated {timeAgo(a.updatedAt)}</p>
                <p className="mt-1 text-sm text-muted">Interview date, time and joining details are communicated by the recruiter outside this portal.</p>
                <Button variant="outline" href={routes.student.application(a.id)} className="mt-4">
                  View application
                </Button>
              </Card>
            ))
          )}
          <LoadMore hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()} />
        </div>
        <Card className="h-fit border-brand bg-brand p-5 text-white">
          <h2 className="text-lg font-semibold">Be ready for the next conversation</h2>
          <p className="mt-2 text-sm text-white/80">Check your email for the recruiter&apos;s message. Keep your profile and current resume up to date before each round.</p>
          {env.supportEmail && (
            <Button variant="light" href={`mailto:${env.supportEmail}`} className="mt-4">
              Contact placement team
            </Button>
          )}
        </Card>
      </div>
    </>
  );
}

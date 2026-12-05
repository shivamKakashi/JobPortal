'use client';

import { Bookmark } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { ErrorAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { routes } from '@/config/routes';
import { useSavedJobs } from '../queries';
import { JobCard } from './job-card';

/** /saved: open saved jobs first, then the ones that closed. */
export function SavedJobsScreen() {
  const saved = useSavedJobs();
  const items = saved.data?.data ?? [];
  const open = items.filter((j) => j.open !== false);
  const closed = items.filter((j) => j.open === false);

  return (
    <>
      <PageHeader eyebrow="Jobs" title="Saved jobs" description="We send you a reminder 48 hours before a saved job closes, if you have not applied yet." />
      <ErrorAlert error={saved.error} />
      {saved.isLoading ? (
        <PageLoader />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState icon={<Bookmark className="size-5" />} title="Nothing saved yet" action={<Button href={routes.student.jobs} size="sm">Browse jobs</Button>}>
            Tap the bookmark on any job to keep it here.
          </EmptyState>
        </Card>
      ) : (
        <div className="space-y-3">
          {open.map((j) => (
            <JobCard key={j.id} job={{ ...j, saved: true }} />
          ))}
          {closed.length > 0 && (
            <>
              <div className="flex items-center gap-2 pt-4 text-sm font-semibold text-muted">
                No longer open <Badge>{closed.length}</Badge>
              </div>
              <div className="space-y-3 opacity-60">
                {closed.map((j) => (
                  <JobCard key={j.id} job={{ ...j, saved: true }} />
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}

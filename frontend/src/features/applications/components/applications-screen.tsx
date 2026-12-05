'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ChevronRight, ClipboardList } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { LoadMore } from '@/components/ui/load-more';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { routes } from '@/config/routes';
import { formatDate, label, timeAgo } from '@/lib/utils/format';
import { STAGES } from '../lib/stages';
import { useMyApplicationPages } from '../queries';
import type { Stage } from '../types';
import { StageBadge } from './stage-badge';

/** /applications: every application the student made, filterable by stage. */
export function ApplicationsScreen() {
  const [stage, setStage] = useState<Stage | ''>('');
  const list = useMyApplicationPages({ stage: stage || undefined, limit: 20 });

  return (
    <>
      <PageHeader
        eyebrow="Applications"
        title="My applications"
        description="Every application and where it stands. Open one to see its history or withdraw."
        actions={
          <Select value={stage} onChange={(e) => setStage(e.target.value as Stage | '')} className="w-48">
            <option value="">All stages</option>
            {STAGES.map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </Select>
        }
      />
      <ErrorAlert error={list.error} />
      <Card>
        {list.isLoading ? (
          <PageLoader />
        ) : list.items.length === 0 ? (
          <EmptyState
            icon={<ClipboardList className="size-5" />}
            title={stage ? `No applications at ${label(stage)}` : 'No applications yet'}
            action={
              <Button href={routes.student.jobs} size="sm">
                Find jobs
              </Button>
            }
          >
            When you apply to a job it shows up here.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {list.items.map((a) => (
              <li key={a.id}>
                <Link href={routes.student.application(a.id)} className="flex items-center gap-4 px-5 py-4 hover:bg-paper/70">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-ink">{a.job.title}</div>
                    <div className="mt-0.5 text-[13px] text-muted">
                      {a.job.companyName ?? 'Company'} · applied {formatDate(a.appliedAt)} · updated {timeAgo(a.updatedAt)}
                    </div>
                  </div>
                  <StageBadge stage={a.stage} />
                  <ChevronRight className="size-4 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <LoadMore hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()} />
    </>
  );
}

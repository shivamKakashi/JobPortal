'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Briefcase, Plus } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { ErrorAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table } from '@/components/ui/data-table';
import { LoadMore } from '@/components/ui/load-more';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { Tabs } from '@/components/ui/tabs';
import { routes } from '@/config/routes';
import { useCompany } from '@/features/companies/hooks/use-company';
import { deadlineText, formatDate, label } from '@/lib/utils/format';
import { JOB_STATUS_TONE } from '../lib/options';
import { useCompanyJobPages } from '../queries';
import type { JobStatus } from '../types';

/** /company/[companyId]/jobs: the company's jobs by status, with applicant counts. */
export function CompanyJobsScreen() {
  const { companyId } = useCompany();
  const [status, setStatus] = useState<JobStatus | 'ALL'>('ALL');
  const list = useCompanyJobPages(companyId, { status: status === 'ALL' ? undefined : status, limit: 25 });

  return (
    <>
      <PageHeader
        eyebrow="Recruiting"
        title="Jobs"
        description="Drafts, live jobs and closed jobs. Open a job to see its applicants."
        actions={
          <Button href={routes.company.newJob(companyId)}>
            <Plus className="size-4" /> New job
          </Button>
        }
      />
      <Tabs
        tabs={[
          { value: 'ALL', label: 'All' },
          { value: 'PUBLISHED', label: 'Published' },
          { value: 'DRAFT', label: 'Drafts' },
          { value: 'CLOSED', label: 'Closed' },
        ]}
        value={status}
        onChange={setStatus}
      />
      <ErrorAlert error={list.error} />
      <Card>
        {list.isLoading ? (
          <PageLoader />
        ) : list.items.length === 0 ? (
          <EmptyState
            icon={<Briefcase className="size-5" />}
            title="No jobs here"
            action={
              <Button href={routes.company.newJob(companyId)} size="sm">
                Create a job
              </Button>
            }
          />
        ) : (
          <Table head={['Job', 'Status', 'Deadline', 'Applicants', 'Open', 'New']}>
            {list.items.map((j) => (
              <tr key={j.id} className="hover:bg-paper/60">
                <td className="px-4 py-3">
                  <Link href={routes.company.job(companyId, j.id)} className="font-medium text-ink hover:text-brand">
                    {j.title}
                  </Link>
                  <div className="text-xs text-muted">
                    {label(j.employmentType)} · {label(j.workMode)} · {j.locations.join(', ') || 'Any location'}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <Badge tone={JOB_STATUS_TONE[j.status]}>{label(j.status)}</Badge>
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-muted">
                  {formatDate(j.applicationDeadline)}
                  {j.status === 'PUBLISHED' && <div className="text-xs">{deadlineText(j.applicationDeadline)}</div>}
                </td>
                <td className="px-4 py-3 font-semibold tabular-nums">{j.applicationCounts?.total ?? 0}</td>
                <td className="px-4 py-3 tabular-nums">{j.applicationCounts?.open ?? 0}</td>
                <td className="px-4 py-3">{(j.applicationCounts?.new ?? 0) > 0 ? <Badge tone="blue">{j.applicationCounts!.new}</Badge> : <span className="text-muted">0</span>}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <LoadMore hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()} />
    </>
  );
}

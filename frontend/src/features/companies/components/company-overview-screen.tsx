'use client';

import Link from 'next/link';
import { Briefcase, Plus, Search, Users } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Stat } from '@/components/ui/metric-card';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { routes } from '@/config/routes';
import { JOB_STATUS_TONE } from '@/features/jobs/lib/options';
import { useCompanyJobs } from '@/features/jobs/queries';
import { deadlineText, label } from '@/lib/utils/format';
import { useCompany } from '../hooks/use-company';
import { useMembershipRequests } from '../queries';
import { CompanyStatusBadge, CompanyStatusBanner } from './company-status';

/** /company/[companyId]: the recruiter home: counts, pending HR requests and recent jobs. */
export function CompanyOverviewScreen() {
  const { companyId, company, isAdmin } = useCompany();
  const jobs = useCompanyJobs(companyId, { limit: 100 });
  const requests = useMembershipRequests(companyId, isAdmin);

  if (!company.data) return <PageLoader />;
  const c = company.data.data;
  const list = jobs.data?.data ?? [];
  const published = list.filter((j) => j.status === 'PUBLISHED');
  const openApps = list.reduce((n, j) => n + (j.applicationCounts?.open ?? 0), 0);
  const newApps = list.reduce((n, j) => n + (j.applicationCounts?.new ?? 0), 0);
  const pending = requests.data?.data.length ?? 0;

  return (
    <>
      <PageHeader
        eyebrow={
          <span className="inline-flex items-center gap-2">
            Recruiter overview <CompanyStatusBadge status={c.status} />
          </span>
        }
        title={c.name}
        description={[c.industry, c.location].filter(Boolean).join(' · ') || undefined}
        actions={
          <>
            <Button href={routes.company.talent(companyId)} variant="outline">
              <Search className="size-4" /> Search talent
            </Button>
            <Button href={routes.company.newJob(companyId)}>
              <Plus className="size-4" /> New job
            </Button>
          </>
        }
      />
      <CompanyStatusBanner status={c.status} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Published jobs" value={jobs.isLoading ? '–' : published.length} accent />
        <Stat label="Open applications" value={jobs.isLoading ? '–' : openApps} />
        <Stat label="New (not reviewed)" value={jobs.isLoading ? '–' : newApps} />
        <Stat label="Pending HR requests" value={isAdmin ? pending : '–'} hint={isAdmin ? undefined : 'Visible to company admins'} />
      </div>

      {isAdmin && pending > 0 && (
        <Card className="mt-6 flex flex-wrap items-center justify-between gap-3 border-brand/40 bg-brand-50/60 p-5">
          <div className="flex items-center gap-3">
            <Users className="size-5 text-brand" />
            <span className="text-sm">
              <strong>{pending}</strong> recruiter{pending > 1 ? 's are' : ' is'} waiting for your approval.
            </span>
          </div>
          <Button href={routes.company.team(companyId)} size="sm">
            Review requests
          </Button>
        </Card>
      )}

      <Card className="mt-6">
        <CardHeader
          title="Jobs"
          actions={
            <Link href={routes.company.jobs(companyId)} className="text-sm font-medium text-brand hover:underline">
              All jobs
            </Link>
          }
        />
        {jobs.isLoading ? (
          <PageLoader />
        ) : list.length === 0 ? (
          <EmptyState icon={<Briefcase className="size-5" />} title="No jobs yet" action={<Button href={routes.company.newJob(companyId)} size="sm">Create a job</Button>}>
            Create a draft, add skills and a deadline, then publish it to HiLabs learners.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {list.slice(0, 6).map((j) => (
              <li key={j.id}>
                <Link href={routes.company.job(companyId, j.id)} className="flex flex-wrap items-center gap-4 px-5 py-3.5 hover:bg-paper/70">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{j.title}</div>
                    <div className="text-xs text-muted">
                      {label(j.employmentType)} · {j.status === 'PUBLISHED' ? deadlineText(j.applicationDeadline) : label(j.status)}
                    </div>
                  </div>
                  <div className="text-right text-xs text-muted">
                    <span className="text-base font-bold text-ink tabular-nums">{j.applicationCounts?.total ?? 0}</span> applicants
                    {(j.applicationCounts?.new ?? 0) > 0 && <Badge tone="blue" className="ml-2">{j.applicationCounts!.new} new</Badge>}
                  </div>
                  <Badge tone={JOB_STATUS_TONE[j.status]}>{label(j.status)}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

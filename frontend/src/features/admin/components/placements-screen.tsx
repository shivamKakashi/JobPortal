'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useDeferredValue, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Table } from '@/components/ui/data-table';
import { Input, Select } from '@/components/ui/input';
import { LoadMore } from '@/components/ui/load-more';
import { PageLoader, Spinner } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { routes } from '@/config/routes';
import { StageBadge } from '@/features/applications/components/stage-badge';
import { STAGES } from '@/features/applications/lib/stages';
import type { Stage } from '@/features/applications/types';
import { useSession } from '@/features/auth/components/auth-provider';
import { usePrograms } from '@/features/catalog/queries';
import { cn } from '@/lib/utils/cn';
import { formatDate, label, timeAgo } from '@/lib/utils/format';
import { useAdminCompanies, usePlacement, usePlacements } from '../queries';

/** /admin/placements (Figma "Placement tracking"). `?application=` opens one application's stage history. */
export function PlacementsScreen() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Placements />
    </Suspense>
  );
}

function Placements() {
  const { me } = useSession();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const selected = params.get('application') ?? undefined;
  const [stage, setStage] = useState<Stage | ''>((params.get('stage') as Stage) ?? 'INTERVIEW');
  const [companyId, setCompanyId] = useState('');
  const [programId, setProgramId] = useState('');
  const [cohort, setCohort] = useState('');
  const [query, setQuery] = useState('');
  const companies = useAdminCompanies({ status: 'ACTIVE', limit: 100 });
  const programs = usePrograms();
  const list = usePlacements({
    stage: stage ? [stage] : undefined,
    companyId: companyId || undefined,
    programId: programId || undefined,
    cohort: useDeferredValue(cohort.trim()) || undefined,
    query: useDeferredValue(query.trim()) || undefined,
  });
  const isHr = me?.role === 'PORTAL_HR';
  const select = (id: string) => router.replace(`${pathname}?application=${id}`, { scroll: false });

  return (
    <>
      <PageHeader
        eyebrow="HiLabs HR / Placement operations"
        title="Placement tracking"
        description="Follow learners through each company's hiring stages."
      />
      <Alert tone="info" className="mb-6">
        {isHr
          ? 'Read-only oversight of your assigned companies. Stage changes are made by the company. Recruiter notes are not shown.'
          : 'Read-only oversight of every company. Stage changes are made by the company or through an audited override. Recruiter notes are not shown.'}
      </Alert>

      <Card className="mb-6 p-4">
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Learner name" className="h-9 pl-9" aria-label="Search learners" />
          </div>
          <Select value={companyId} onChange={(e) => setCompanyId(e.target.value)} className="h-9 w-auto" aria-label="Company">
            <option value="">Company: {isHr ? 'assigned' : 'all'}</option>
            {companies.data?.data.map((c) => (
              <option key={c.companyId} value={c.companyId}>
                {c.name}
              </option>
            ))}
          </Select>
          <Select value={programId} onChange={(e) => setProgramId(e.target.value)} className="h-9 w-auto" aria-label="Programme">
            <option value="">Programme: all</option>
            {programs.data?.data.map((p) => (
              <option key={p.programId} value={p.programId}>
                {p.code}
              </option>
            ))}
          </Select>
          <Input value={cohort} onChange={(e) => setCohort(e.target.value)} placeholder="Cohort" className="h-9 w-32" aria-label="Cohort" />
          <Select value={stage} onChange={(e) => setStage(e.target.value as Stage | '')} className="h-9 w-auto" aria-label="Stage">
            <option value="">Stage: all</option>
            {STAGES.map((s) => (
              <option key={s} value={s}>
                Stage: {label(s)}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="min-w-0">
          <CardHeader title={stage ? `Learners at ${label(stage)}` : 'All applications'} />
          <ErrorAlert error={list.error} className="mx-5 mb-4" />
          {list.isLoading ? (
            <PageLoader />
          ) : !list.items.length ? (
            <div className="p-5">
              <EmptyState title="No applications match">Try another stage or company.</EmptyState>
            </div>
          ) : (
            <Table head={['Learner', 'Company', 'Job', 'Stage updated']}>
              {list.items.map((a) => (
                <tr key={a.id} onClick={() => select(a.id)} className={cn('cursor-pointer hover:bg-paper/60', selected === a.id && 'bg-brand-50/60')}>
                  <td className="px-4 py-3">
                    <div className="font-semibold">{a.student.name}</div>
                    <div className="text-xs text-muted">{[a.student.program ?? label(a.student.learnerType), a.student.cohort].filter(Boolean).join(' · ')}</div>
                  </td>
                  <td className="px-4 py-3">{a.company.name}</td>
                  <td className="px-4 py-3">
                    <div>{a.job.title}</div>
                    {!stage && <StageBadge stage={a.stage} />}
                  </td>
                  <td className="px-4 py-3 text-muted">{timeAgo(a.updatedAt)}</td>
                </tr>
              ))}
            </Table>
          )}
          <LoadMore label="Load more applications" hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()} />
        </Card>
        <StageHistory applicationId={selected} />
      </div>
    </>
  );
}

function StageHistory({ applicationId }: { applicationId?: string }) {
  const q = usePlacement(applicationId);
  if (!applicationId) {
    return (
      <Card className="h-fit p-5 text-sm text-muted">
        Select an application to see its stage history.
      </Card>
    );
  }
  if (q.isLoading) {
    return (
      <Card className="grid h-40 place-items-center">
        <Spinner />
      </Card>
    );
  }
  if (!q.data) return <ErrorAlert error={q.error} />;
  const a = q.data.data;
  // Oldest first, as a chain: Applied → Under review → …
  const chain = [...a.history].sort((x, y) => x.at.localeCompare(y.at));
  const last = chain[chain.length - 1];
  return (
    <Card className="h-fit">
      <CardHeader title={`${a.student.name} · Stage history`} description={`${a.job.title} at ${a.company.name}`} />
      <div className="space-y-4 px-5 pb-5">
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          {chain.map((h, i) => (
            <span key={`${h.to}-${h.at}`} className="inline-flex items-center gap-1.5">
              {i > 0 && <ArrowRight className="size-3.5 text-muted" />}
              <span className={i === chain.length - 1 ? 'font-semibold text-brand' : 'text-ink'}>{label(h.to)}</span>
            </span>
          ))}
        </div>
        {last && (
          <p className="text-sm text-muted">
            Current stage set by {last.byName ?? 'the company'} on {formatDate(last.at)}.
          </p>
        )}
        {(a.rejectionReason || a.withdrawalReason) && (
          <p className="text-sm text-muted">Reason: {label(a.rejectionReason ?? a.withdrawalReason ?? '')}</p>
        )}
        <Button variant="outline" href={routes.admin.student(a.student.id)}>
          View learner profile
        </Button>
      </div>
    </Card>
  );
}

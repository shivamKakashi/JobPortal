'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { CalendarCheck, Mail, Phone } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Table } from '@/components/ui/data-table';
import { LoadMore } from '@/components/ui/load-more';
import { PageLoader, Spinner } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { useToast } from '@/components/ui/toast';
import { routes } from '@/config/routes';
import { useCompany } from '@/features/companies/hooks/use-company';
import { cn } from '@/lib/utils/cn';
import { timeAgo } from '@/lib/utils/format';
import { useCandidate, useCompanyApplications, useMoveStage, useStageCounts } from '../queries';

/**
 * /company/[companyId]/interviews (Figma "Interview tracking"): applicants at the Interview stage,
 * most recently moved first. The portal tracks the stage, not appointments.
 */
export function CompanyInterviewsScreen() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Interviews />
    </Suspense>
  );
}

function Interviews() {
  const { companyId, company } = useCompany();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const selected = params.get('application') ?? undefined;
  const list = useCompanyApplications(companyId, { stage: ['INTERVIEW'], sort: 'updatedAt', limit: 50 });
  const counts = useStageCounts(companyId);
  const n = counts.data?.data.counts.INTERVIEW;

  return (
    <>
      <PageHeader eyebrow={`${company.data?.data.name ?? 'Company'} / Interviews`} title="Interview tracking" description="Scheduling is handled outside this portal." />
      <Alert tone="info" className="mb-6">
        {n ?? 'Some'} applicants are at Interview. This view tracks application stage, not appointments. Send dates and joining details from your own calendar.
      </Alert>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="min-w-0">
          <CardHeader title="Applicants at Interview" />
          <ErrorAlert error={list.error} className="mx-5 mb-4" />
          {list.isLoading ? (
            <PageLoader />
          ) : !list.items.length ? (
            <div className="p-5">
              <EmptyState icon={<CalendarCheck className="size-5" />} title="No one is at Interview">
                Move a shortlisted applicant to Interview from their page.
              </EmptyState>
            </div>
          ) : (
            <Table head={['Candidate', 'Role', 'Stage updated', 'Next action']}>
              {list.items.map((a) => (
                <tr
                  key={a.id}
                  onClick={() => router.replace(`${pathname}?application=${a.id}`, { scroll: false })}
                  className={cn('cursor-pointer hover:bg-paper/60', selected === a.id && 'bg-brand-50/60')}
                >
                  <td className="px-4 py-3 font-semibold">{a.student.name}</td>
                  <td className="px-4 py-3">{a.job.title}</td>
                  <td className="px-4 py-3 text-muted">{timeAgo(a.updatedAt)}</td>
                  <td className="px-4 py-3">
                    <Link href={routes.company.candidate(companyId, a.id)} onClick={(e) => e.stopPropagation()} className="font-medium text-brand hover:underline">
                      Review outcome
                    </Link>
                  </td>
                </tr>
              ))}
            </Table>
          )}
          <LoadMore hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()} />
        </Card>
        {selected ? <InterviewDetail companyId={companyId} applicationId={selected} /> : <Card className="h-fit p-5 text-sm text-muted">Select a candidate to see their contact details.</Card>}
      </div>
    </>
  );
}

function InterviewDetail({ companyId, applicationId }: { companyId: string; applicationId: string }) {
  const q = useCandidate(companyId, applicationId);
  const move = useMoveStage(companyId, applicationId);
  const toast = useToast();
  if (q.isLoading) {
    return (
      <Card className="grid h-40 place-items-center">
        <Spinner />
      </Card>
    );
  }
  if (!q.data) return <ErrorAlert error={q.error} />;
  const a = q.data.data;
  const s = a.snapshot;
  return (
    <Card className="h-fit">
      <CardHeader title={`${s.firstName} ${s.lastName}`} description={s.headline ?? undefined} />
      <div className="space-y-3 px-5 pb-5 text-sm">
        <ErrorAlert error={move.error} />
        {a.contact ? (
          <>
            <a href={`mailto:${a.contact.email}`} className="flex items-center gap-2 text-brand hover:underline">
              <Mail className="size-4" /> {a.contact.email}
            </a>
            {a.contact.phone && (
              <a href={`tel:${a.contact.phone}`} className="flex items-center gap-2 text-ink">
                <Phone className="size-4 text-muted" /> {a.contact.phone}
              </a>
            )}
          </>
        ) : (
          <p className="text-muted">Contact details are not available for this application.</p>
        )}
        <div className="flex flex-wrap gap-2 pt-2">
          <Button variant="outline" href={routes.company.candidate(companyId, applicationId)}>
            Review candidate
          </Button>
          {a.stage === 'INTERVIEW' && (
            <Button
              loading={move.isPending}
              onClick={() => move.mutate({ move: { toStage: 'OFFERED', notify: true }, etag: q.data.etag }, { onSuccess: () => toast('Moved to Offered') })}
            >
              Move to offered
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}

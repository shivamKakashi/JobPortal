'use client';

import Link from 'next/link';
import { useDeferredValue, useState } from 'react';
import { Search, Users } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader } from '@/components/ui/card';
import { Table } from '@/components/ui/data-table';
import { Input, Select } from '@/components/ui/input';
import { LoadMore } from '@/components/ui/load-more';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { routes } from '@/config/routes';
import { useCompany } from '@/features/companies/hooks/use-company';
import { useCompanyJobs } from '@/features/jobs/queries';
import { cn } from '@/lib/utils/cn';
import { experienceText, label } from '@/lib/utils/format';
import { FORWARD_STAGES, STAGES } from '../lib/stages';
import { useCompanyApplications, useStageCounts } from '../queries';
import type { PipelineQuery, Stage } from '../types';
import { StageBadge } from './stage-badge';

/**
 * /company/[companyId]/applicants (Figma "Applicants"): every applicant across the company's jobs,
 * with stage counts. Bulk moves stay on each job's page.
 */
export function CompanyApplicantsScreen() {
  const { companyId, company } = useCompany();
  const [jobId, setJobId] = useState('');
  const [stage, setStage] = useState<Stage | ''>('UNDER_REVIEW');
  const [qualification, setQualification] = useState<PipelineQuery['qualification'] | ''>('');
  const [text, setText] = useState('');
  const query = useDeferredValue(text.trim());
  const jobs = useCompanyJobs(companyId, { limit: 100 });
  const counts = useStageCounts(companyId, jobId || undefined);
  const list = useCompanyApplications(companyId, {
    jobId: jobId || undefined,
    stage: stage ? [stage] : undefined,
    qualification: qualification || undefined,
    query: query || undefined,
    limit: 50,
  });
  const job = jobs.data?.data.find((j) => j.id === jobId);
  const c = counts.data?.data;

  return (
    <>
      <PageHeader
        eyebrow={`${company.data?.data.name ?? 'Company'} / Applicants`}
        title="A clear path from talent to team."
        description={job ? `${job.title} · ${label(job.status)} · ${job.openings ?? 1} openings` : 'Applicants across every job. Open a job to move several at once.'}
        actions={
          <Select value={jobId} onChange={(e) => setJobId(e.target.value)} className="w-64" aria-label="Job">
            <option value="">All jobs</option>
            {jobs.data?.data.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
              </option>
            ))}
          </Select>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {FORWARD_STAGES.map((s) => (
          <button
            key={s}
            onClick={() => setStage(stage === s ? '' : s)}
            aria-pressed={stage === s}
            className={cn('rounded-lg border px-4 py-3 text-left transition-colors', stage === s ? 'border-brand-100 bg-brand-50' : 'border-line bg-white hover:bg-paper')}
          >
            <div className={cn('text-sm', stage === s ? 'text-brand' : 'text-muted')}>{label(s)}</div>
            <div className="mt-1 text-2xl font-semibold text-ink tabular-nums">{c?.counts[s] ?? '–'}</div>
          </button>
        ))}
      </div>

      <Card className="mb-6 p-4">
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Name or programme" className="h-9 pl-9" aria-label="Search applicants" />
          </div>
          <Select value={stage} onChange={(e) => setStage(e.target.value as Stage | '')} className="h-9 w-auto" aria-label="Stage">
            <option value="">Stage: all</option>
            {STAGES.map((s) => (
              <option key={s} value={s}>
                Stage: {label(s)}
              </option>
            ))}
          </Select>
          <Select value={qualification} onChange={(e) => setQualification(e.target.value as PipelineQuery['qualification'] | '')} className="h-9 w-auto" aria-label="Qualification">
            <option value="">Qualification: any</option>
            <option value="QUALIFIED">Qualified</option>
            <option value="NOT_QUALIFIED">Not qualified</option>
          </Select>
        </div>
      </Card>

      <Card>
        <CardHeader title={`${stage ? label(stage) : 'All stages'} · ${stage && c ? c.counts[stage] : (c?.total ?? '…')} applicants`} />
        <ErrorAlert error={list.error} className="mx-5 mb-4" />
        {list.isLoading ? (
          <PageLoader />
        ) : !list.items.length ? (
          <div className="p-5">
            <EmptyState icon={<Users className="size-5" />} title="No applicants match" />
          </div>
        ) : (
          <Table head={['Applicant', 'Job', 'Programme / cohort', 'Experience', 'Qualification', 'Stage']}>
            {list.items.map((a) => (
              <tr key={a.id} className="hover:bg-paper/60">
                <td className="px-4 py-3">
                  <Link href={routes.company.candidate(companyId, a.id)} className="font-semibold text-ink hover:text-brand">
                    {a.student.name}
                  </Link>
                  <div className="text-xs text-muted">{a.student.headline ?? ''}</div>
                </td>
                <td className="px-4 py-3">{a.job.title}</td>
                <td className="px-4 py-3">{[a.student.program ?? label(a.student.learnerType), a.student.batchYear].filter(Boolean).join(' · ')}</td>
                <td className="px-4 py-3">{experienceText(a.student.totalExperienceMonths)}</td>
                <td className="px-4 py-3">
                  <Badge tone={a.qualification === 'QUALIFIED' ? 'green' : 'neutral'}>{a.qualification === 'QUALIFIED' ? 'Qualified' : 'Not qualified'}</Badge>
                </td>
                <td className="px-4 py-3">
                  <StageBadge stage={a.stage} />
                </td>
              </tr>
            ))}
          </Table>
        )}
        <LoadMore label="Load more applicants" hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()} />
      </Card>

      <Alert tone="warning" className="mt-6">
        Qualification is informational only. It compares the profile with the job&apos;s mandatory skills and experience; it never hides or rejects an applicant.
      </Alert>
    </>
  );
}

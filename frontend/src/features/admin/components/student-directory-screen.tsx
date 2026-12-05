'use client';

import Link from 'next/link';
import { useDeferredValue, useState } from 'react';
import { FileUp, ListChecks, Search } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Table } from '@/components/ui/data-table';
import { Input, Select } from '@/components/ui/input';
import { LoadMore } from '@/components/ui/load-more';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { routes } from '@/config/routes';
import { StageBadge } from '@/features/applications/components/stage-badge';
import { STAGES } from '@/features/applications/lib/stages';
import type { Stage } from '@/features/applications/types';
import { usePrograms } from '@/features/catalog/queries';
import type { LearnerType } from '@/features/student-profile/types';
import { label } from '@/lib/utils/format';
import { useStudentDirectory } from '../queries';
import type { StudentDirectoryQuery, UserStatus } from '../types';

/** /admin/students: the learner directory (Figma "Student directory"). */
export function StudentDirectoryScreen() {
  const [query, setQuery] = useState('');
  const [programId, setProgramId] = useState('');
  const [cohort, setCohort] = useState('');
  const [batchYear, setBatchYear] = useState('');
  const [learnerType, setLearnerType] = useState<LearnerType | ''>('');
  const [status, setStatus] = useState<UserStatus | ''>('');
  const [placementStage, setPlacementStage] = useState<Stage | ''>('');
  const programs = usePrograms();

  const filters: StudentDirectoryQuery = {
    query: useDeferredValue(query.trim()) || undefined,
    programId: programId || undefined,
    cohort: useDeferredValue(cohort.trim()) || undefined,
    batchYear: batchYear ? Number(batchYear) : undefined,
    learnerType: learnerType || undefined,
    status: status || undefined,
    placementStage: placementStage || undefined,
  };
  const list = useStudentDirectory(filters);

  return (
    <>
      <PageHeader
        eyebrow="HiLabs HR / Placement operations"
        title="Student directory"
        description="Find learners by programme, cohort, batch year and learner type."
        actions={
          <>
            <Button variant="outline" href={routes.admin.allowlist}>
              <ListChecks className="size-4" /> View allowlist
            </Button>
            <Button href={routes.admin.importLearners}>
              <FileUp className="size-4" /> Import learners
            </Button>
          </>
        }
      />

      <Card className="mb-6 p-4">
        <div className="relative mb-3">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name or email" className="pl-9" aria-label="Search learners" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Select value={programId} onChange={(e) => setProgramId(e.target.value)} className="h-9 w-auto" aria-label="Programme">
            <option value="">Programme: all</option>
            {programs.data?.data.map((p) => (
              <option key={p.programId} value={p.programId}>
                {p.code} · {p.name}
              </option>
            ))}
          </Select>
          <Input value={cohort} onChange={(e) => setCohort(e.target.value)} placeholder="Cohort" className="h-9 w-32" aria-label="Cohort" />
          <Input type="number" value={batchYear} onChange={(e) => setBatchYear(e.target.value)} placeholder="Batch year" className="h-9 w-32" aria-label="Batch year" />
          <Select value={learnerType} onChange={(e) => setLearnerType(e.target.value as LearnerType | '')} className="h-9 w-auto" aria-label="Learner type">
            <option value="">Learner type: all</option>
            <option value="ENROLLED">Enrolled</option>
            <option value="PLACEMENT_SUPPORT">Placement support</option>
          </Select>
          <Select value={status} onChange={(e) => setStatus(e.target.value as UserStatus | '')} className="h-9 w-auto" aria-label="Account status">
            <option value="">Status: all</option>
            <option value="ACTIVE">Active</option>
            <option value="PENDING_ACTIVATION">Pending activation</option>
            <option value="DEACTIVATED">Deactivated</option>
          </Select>
          <Select value={placementStage} onChange={(e) => setPlacementStage(e.target.value as Stage | '')} className="h-9 w-auto" aria-label="Application stage">
            <option value="">Stage: any</option>
            {STAGES.map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      <Card>
        <CardHeader title="Learner directory" />
        <ErrorAlert error={list.error} className="mx-5 mb-4" />
        {list.isLoading ? (
          <PageLoader />
        ) : !list.items.length ? (
          <div className="p-5">
            <EmptyState title="No learners match these filters">Clear a filter, or import learners to add them to the allowlist.</EmptyState>
          </div>
        ) : (
          <Table head={['Learner', 'Programme / cohort', 'Profile', 'Placement']}>
            {list.items.map((s) => (
              <tr key={s.studentId} className="hover:bg-paper/60">
                <td className="px-4 py-3">
                  <Link href={routes.admin.student(s.studentId)} className="font-semibold text-ink hover:text-brand">
                    {s.name}
                  </Link>
                  <div className="text-xs text-muted">{s.email}</div>
                  {s.status !== 'ACTIVE' && <div className="mt-1 text-xs text-warning">{label(s.status)}</div>}
                </td>
                <td className="px-4 py-3">
                  <div>{s.program?.name ?? label(s.learnerType)}</div>
                  <div className="text-xs text-muted">{[s.cohort, s.batchYear].filter(Boolean).join(' · ') || '—'}</div>
                </td>
                <td className="px-4 py-3">
                  {s.profileCompletion}% · {s.discoverable ? 'Discoverable' : 'Hidden'}
                </td>
                <td className="px-4 py-3">
                  {s.placement ? (
                    <div>
                      <StageBadge stage={s.placement.stage} />
                      <div className="mt-1 text-xs text-muted">{s.placement.companyName}</div>
                    </div>
                  ) : (
                    <span className="text-muted">{s.applicationCount ? `${s.applicationCount} applications` : 'No applications'}</span>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
        <LoadMore label="Load more learners" hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()} />
      </Card>

      <Alert tone="info" className="mt-6">
        College or university appears in a learner&apos;s education only. It is not an enrolment field and cannot be filtered here.
      </Alert>
    </>
  );
}

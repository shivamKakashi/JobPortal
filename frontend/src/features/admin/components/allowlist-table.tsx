'use client';

import { useEffect, useState } from 'react';
import { GraduationCap, Search } from 'lucide-react';
import { ErrorAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table } from '@/components/ui/data-table';
import { Input, Select } from '@/components/ui/input';
import { LoadMore } from '@/components/ui/load-more';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { useToast } from '@/components/ui/toast';
import { usePrograms } from '@/features/catalog/queries';
import type { LearnerType } from '@/features/student-profile/types';
import { formatDate, label } from '@/lib/utils/format';
import { useAllowlistPages, useRevokeAllowlistEntry } from '../queries';
import type { AllowlistQuery } from '../types';

/** Who may sign up as a student, filterable, with revoke for unused entries. */
export function AllowlistTable() {
  const programs = usePrograms();
  const revoke = useRevokeAllowlistEntry();
  const [status, setStatus] = useState<AllowlistQuery['status'] | ''>('');
  const [learnerType, setLearnerType] = useState<LearnerType | ''>('');
  const [programId, setProgramId] = useState('');
  const [cohort, setCohort] = useState('');
  const [batchYear, setBatchYear] = useState('');
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const toast = useToast();
  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);

  const list = useAllowlistPages({
    status: status || undefined,
    learnerType: learnerType || undefined,
    programId: programId || undefined,
    cohort: cohort.trim() || undefined,
    batchYear: batchYear || undefined,
    query: query || undefined,
    limit: 50,
  });
  const programName = (id: string | null) => programs.data?.data.find((p) => p.programId === id)?.code;

  return (
    <>
      <div className="mb-4 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <div className="relative sm:col-span-3 lg:col-span-2">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Email or name" className="pl-9" />
        </div>
        <Select value={status} onChange={(e) => setStatus(e.target.value as AllowlistQuery['status'] | '')}>
          <option value="">Any status</option>
          <option value="AVAILABLE">Not signed up</option>
          <option value="CLAIMED">Signed up</option>
          <option value="REVOKED">Revoked</option>
        </Select>
        <Select value={learnerType} onChange={(e) => setLearnerType(e.target.value as LearnerType | '')}>
          <option value="">Any learner type</option>
          <option value="ENROLLED">Enrolled</option>
          <option value="PLACEMENT_SUPPORT">Placement support</option>
        </Select>
        <Select value={programId} onChange={(e) => setProgramId(e.target.value)}>
          <option value="">Any program</option>
          {programs.data?.data.map((p) => (
            <option key={p.programId} value={p.programId}>
              {p.code} · {p.name}
            </option>
          ))}
        </Select>
        <div className="grid grid-cols-2 gap-2">
          <Input value={cohort} onChange={(e) => setCohort(e.target.value)} placeholder="Cohort" />
          <Input type="number" value={batchYear} onChange={(e) => setBatchYear(e.target.value)} placeholder="Batch" />
        </div>
      </div>
      <ErrorAlert error={revoke.error ?? list.error} className="mb-4" />
      <Card>
        {list.isLoading ? (
          <PageLoader />
        ) : list.items.length === 0 ? (
          <EmptyState icon={<GraduationCap className="size-5" />} title="No allowlist entries match">
            Import a CSV of learner emails to let them sign up.
          </EmptyState>
        ) : (
          <Table head={['Email', 'Name', 'Learner', 'Program / cohort', 'Batch', 'Status', '']}>
            {list.items.map((e) => (
              <tr key={e.entryId}>
                <td className="px-4 py-2.5 font-medium">{e.email}</td>
                <td className="px-4 py-2.5">{[e.firstName, e.lastName].filter(Boolean).join(' ') || '—'}</td>
                <td className="px-4 py-2.5 text-muted">{label(e.learnerType)}</td>
                <td className="px-4 py-2.5 text-muted">{[e.programCode ?? programName(e.programId), e.cohort].filter(Boolean).join(' · ') || '—'}</td>
                <td className="px-4 py-2.5 text-muted">{e.batchYear ?? '—'}</td>
                <td className="px-4 py-2.5">
                  <Badge tone={e.status === 'CLAIMED' ? 'green' : e.status === 'AVAILABLE' ? 'blue' : 'neutral'}>
                    {e.status === 'CLAIMED' ? `Signed up ${formatDate(e.claimedAt)}` : e.status === 'AVAILABLE' ? 'Not signed up' : 'Revoked'}
                  </Badge>
                </td>
                <td className="px-4 py-2.5 text-right">
                  {e.status === 'AVAILABLE' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-danger"
                      onClick={() => revoke.mutate(e.entryId, { onSuccess: () => toast(`${e.email} revoked`) })}
                    >
                      Revoke
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <LoadMore hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()} />
    </>
  );
}

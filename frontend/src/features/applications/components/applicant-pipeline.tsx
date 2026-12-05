'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Search, Users } from 'lucide-react';
import { ErrorAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { LoadMore } from '@/components/ui/load-more';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { routes } from '@/config/routes';
import type { CompanyJob } from '@/features/jobs/types';
import { experienceText, label, timeAgo } from '@/lib/utils/format';
import { STAGES } from '../lib/stages';
import { usePipeline } from '../queries';
import type { PipelineQuery, Stage } from '../types';
import { BulkMoveDialog } from './bulk-move-dialog';
import { StageBadge } from './stage-badge';

/** A job's applicants: search, filter, sort, select and move in bulk. */
export function ApplicantPipeline({ companyId, job }: { companyId: string; job: CompanyJob }) {
  const [stage, setStage] = useState<Stage | ''>('');
  const [qualification, setQualification] = useState<PipelineQuery['qualification'] | ''>('');
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('appliedAt');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);

  const list = usePipeline(
    companyId,
    job.id,
    { stage: stage || undefined, qualification: qualification || undefined, query: query || undefined, sort, limit: 50 },
    job.status !== 'DRAFT',
  );

  if (job.status === 'DRAFT') {
    return (
      <Card>
        <EmptyState icon={<Users className="size-5" />} title="Publish to start receiving applicants">
          Applicants appear here with a Qualified / Not qualified label based on the required skills and experience.
        </EmptyState>
      </Card>
    );
  }

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search name or program" className="pl-9" />
        </div>
        <Select value={stage} onChange={(e) => setStage(e.target.value as Stage | '')} className="w-44">
          <option value="">All stages</option>
          {STAGES.map((s) => (
            <option key={s} value={s}>
              {label(s)}
            </option>
          ))}
        </Select>
        <Select value={qualification} onChange={(e) => setQualification(e.target.value as PipelineQuery['qualification'] | '')} className="w-44">
          <option value="">Any qualification</option>
          <option value="QUALIFIED">Qualified</option>
          <option value="NOT_QUALIFIED">Not qualified</option>
        </Select>
        <Select value={sort} onChange={(e) => setSort(e.target.value)} className="w-48">
          <option value="appliedAt">Newest applicants</option>
          <option value="qualification">Qualified first</option>
          <option value="matchScore">Match score (beta)</option>
        </Select>
      </div>

      {selected.size > 0 && (
        <div className="mb-3 flex items-center justify-between rounded-sm bg-navy px-4 py-2.5 text-sm text-white">
          <span>{selected.size} selected</span>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" className="text-white hover:bg-white/10" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
            <Button size="sm" onClick={() => setBulkOpen(true)}>
              Move stage
            </Button>
          </div>
        </div>
      )}

      <ErrorAlert error={list.error} className="mb-3" />
      <Card>
        {list.isLoading ? (
          <PageLoader />
        ) : list.items.length === 0 ? (
          <EmptyState icon={<Users className="size-5" />} title="No applicants match" />
        ) : (
          <ul className="divide-y divide-line">
            {list.items.map((a) => (
              <li key={a.id} className="flex items-center gap-3 px-4 py-3 hover:bg-paper/60">
                <input type="checkbox" className="size-4 accent-brand" checked={selected.has(a.id)} onChange={() => toggle(a.id)} aria-label={`Select ${a.student.name}`} />
                <Link href={routes.company.candidate(companyId, a.id)} className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-ink">{a.student.name}</div>
                    <div className="truncate text-xs text-muted">
                      {a.student.headline ?? '—'} · {a.student.program ?? label(a.student.learnerType)}
                      {a.student.batchYear ? ` · ${a.student.batchYear}` : ''} · {experienceText(a.student.totalExperienceMonths)}
                    </div>
                  </div>
                  {a.matchScore != null && (
                    <span className="text-xs text-muted">
                      Match <strong className="text-ink">{a.matchScore}</strong>
                    </span>
                  )}
                  <Badge tone={a.qualification === 'QUALIFIED' ? 'green' : 'neutral'}>{a.qualification === 'QUALIFIED' ? 'Qualified' : 'Not qualified'}</Badge>
                  <StageBadge stage={a.stage} />
                  <span className="w-20 text-right text-xs text-muted">{timeAgo(a.appliedAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <LoadMore hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()} />

      {bulkOpen && (
        <BulkMoveDialog
          companyId={companyId}
          ids={[...selected]}
          stages={list.items.filter((a) => selected.has(a.id)).map((a) => a.stage)}
          onClose={() => setBulkOpen(false)}
          onDone={() => setSelected(new Set())}
        />
      )}
    </>
  );
}

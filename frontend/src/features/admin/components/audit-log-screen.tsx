'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight, FileClock } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { ErrorAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { LoadMore } from '@/components/ui/load-more';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { useSession } from '@/features/auth/components/auth-provider';
import { cn } from '@/lib/utils/cn';
import { formatDateTime, label } from '@/lib/utils/format';
import { useAuditLogPages } from '../queries';
import type { AuditLog } from '../types';

/** /admin/audit: every change, filterable, with before and after values. */
export function AuditLogScreen() {
  const { me } = useSession();
  const [targetType, setTargetType] = useState('');
  const [action, setAction] = useState('');
  const [targetId, setTargetId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const list = useAuditLogPages({
    targetType: targetType.trim() || undefined,
    action: action.trim() || undefined,
    targetId: targetId.trim() || undefined,
    from: from ? new Date(from).toISOString() : undefined,
    to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined,
    limit: 50,
  });

  return (
    <>
      <PageHeader
        eyebrow="Compliance"
        title="Audit log"
        description={me?.role === 'PORTAL_HR' ? 'Changes to the companies assigned to you.' : 'Every change made on the platform, with before and after values.'}
      />
      <Card className="mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="Target type">
          <Input value={targetType} onChange={(e) => setTargetType(e.target.value)} placeholder="companies, applications…" />
        </Field>
        <Field label="Action">
          <Input value={action} onChange={(e) => setAction(e.target.value)} placeholder="update, company_assigned…" />
        </Field>
        <Field label="Target ID">
          <Input value={targetId} onChange={(e) => setTargetId(e.target.value)} className="font-mono" />
        </Field>
        <Field label="From">
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="To">
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
      </Card>
      <ErrorAlert error={list.error} className="mb-4" />
      <Card>
        {list.isLoading ? (
          <PageLoader />
        ) : list.items.length === 0 ? (
          <EmptyState icon={<FileClock className="size-5" />} title="No audit entries match" />
        ) : (
          <ul className="divide-y divide-line">
            {list.items.map((row) => (
              <AuditRow key={row.id} row={row} />
            ))}
          </ul>
        )}
      </Card>
      <LoadMore hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()} />
    </>
  );
}

function AuditRow({ row }: { row: AuditLog }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-start gap-3 px-5 py-3 text-left hover:bg-paper/60">
        {open ? <ChevronDown className="mt-0.5 size-4 text-muted" /> : <ChevronRight className="mt-0.5 size-4 text-muted" />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge tone={row.action.startsWith('override') ? 'red' : 'blue'}>{label(row.action)}</Badge>
            <span className="font-medium">{label(row.targetType)}</span>
            <span className="truncate font-mono text-xs text-muted">{row.targetId}</span>
          </div>
          <div className="mt-0.5 text-xs text-muted">
            {row.actorName ?? 'System'}
            {row.actorRole && ` (${label(row.actorRole)})`} · {formatDateTime(row.createdAt)}
            {row.reason && ` · “${row.reason}”`}
          </div>
        </div>
      </button>
      {open && (
        <div className="grid gap-3 px-5 pb-4 pl-12 md:grid-cols-2">
          <Json title="Before" value={row.before} />
          <Json title="After" value={row.after} highlight />
          <div className="text-xs text-muted md:col-span-2">
            IP {row.ip ?? '—'} · request {row.companyId ? `· company ${row.companyId}` : ''}
          </div>
        </div>
      )}
    </li>
  );
}

function Json({ title, value, highlight }: { title: string; value: unknown; highlight?: boolean }) {
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-muted">{title}</div>
      <pre className={cn('max-h-72 overflow-auto rounded-sm p-3 font-mono text-[11.5px] leading-relaxed', highlight ? 'bg-navy text-white' : 'bg-paper text-ink')}>
        {value == null ? '—' : JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}

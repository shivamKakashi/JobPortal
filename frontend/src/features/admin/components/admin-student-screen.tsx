'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { CheckCircle2, Circle, Eye, Lock, ShieldAlert } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Table } from '@/components/ui/data-table';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { KeyValue } from '@/components/ui/key-value';
import { LoadMore } from '@/components/ui/load-more';
import { PageLoader } from '@/components/ui/spinner';
import { useToast } from '@/components/ui/toast';
import { routes } from '@/config/routes';
import { StageBadge } from '@/features/applications/components/stage-badge';
import { useSession } from '@/features/auth/components/auth-provider';
import { viewFile } from '@/features/files/lib/transfer';
import { ProfileView } from '@/features/student-profile/components/profile-view';
import { formatDate, formatDateTime, label } from '@/lib/utils/format';
import { EMPTY_ENROLMENT, toEnrolment, type EnrolmentDraft } from '../lib/enrolment';
import { useAdminStudent, useAdminStudentApplications, useReapplyGrants, useStudentAction } from '../queries';
import type { AdminStudent, StudentAction } from '../types';
import { EnrolmentFields } from './enrolment-fields';

const SECTION_LABEL: Record<string, string> = {
  personal: 'Personal details',
  education: 'Education',
  experience: 'Experience',
  projects: 'Projects',
  skills: 'Skills',
  resume: 'Current resume',
  photo: 'Photo',
};

/**
 * /admin/students/[studentId] (Figma "Student profile"): the learner's profile, readiness,
 * enrolment, read-only application history and the staff actions that used to need a pasted ID.
 */
export function AdminStudentScreen() {
  const { studentId } = useParams<{ studentId: string }>();
  const q = useAdminStudent(studentId);
  const toast = useToast();

  if (q.isLoading) return <PageLoader />;
  if (!q.data) {
    return (
      <>
        <PageHeader back={{ href: routes.admin.students, label: 'Student directory' }} title="Learner not found" />
        <ErrorAlert error={q.error} />
      </>
    );
  }
  const s = q.data.data;
  const name = `${s.firstName} ${s.lastName}`;

  return (
    <>
      <PageHeader
        back={{ href: routes.admin.students, label: 'Student directory' }}
        eyebrow="HiLabs HR / Student profile"
        title={name}
        description={[s.headline, s.location].filter(Boolean).join(' · ') || undefined}
        actions={
          s.currentResumeFileId ? (
            <Button variant="outline" onClick={() => viewFile(s.currentResumeFileId!).catch((e: Error) => toast(e.message, 'error'))}>
              <Eye className="size-4" /> View current resume
            </Button>
          ) : undefined
        }
      />
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Badge tone={s.status === 'ACTIVE' ? 'green' : s.status === 'DEACTIVATED' ? 'red' : 'amber'}>{label(s.status)}</Badge>
        <Badge tone={s.discoverable ? 'blue' : 'neutral'}>{s.discoverable ? 'Discoverable' : 'Hidden from talent search'}</Badge>
        <span className="text-xs text-muted">
          {s.email} · joined {formatDate(s.createdAt)}
          {s.lastLoginAt ? ` · last signed in ${formatDateTime(s.lastLoginAt)}` : ''}
        </span>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          <ProfileView p={s} />
          <ApplicationHistory studentId={studentId} />
          <ReapplyException studentId={studentId} />
        </div>
        <div className="space-y-6">
          <Readiness s={s} />
          <EnrolmentCard s={s} />
          <AccountCard s={s} />
        </div>
      </div>
      <p className="mt-6 flex items-center gap-1.5 text-xs text-muted">
        <Lock className="size-3.5" /> Recruiters&apos; private notes are never shown to HiLabs staff.
      </p>
    </>
  );
}

function Readiness({ s }: { s: AdminStudent }) {
  return (
    <Card>
      <CardHeader title="Profile readiness" />
      <div className="px-5 pb-5">
        <div className="text-2xl font-semibold text-ink">
          {s.completion.percentage}% · <span className="text-base font-medium text-muted">{label(s.completion.label)}</span>
        </div>
        <ul className="mt-4 space-y-2 text-sm">
          {s.completion.sections.map((sec) => (
            <li key={sec.key} className="flex items-center gap-2">
              {sec.complete ? <CheckCircle2 className="size-4 text-success" /> : <Circle className="size-4 text-muted" />}
              <span className={sec.complete ? 'text-ink' : 'text-muted'}>{SECTION_LABEL[sec.key] ?? label(sec.key)}</span>
              <span className="ml-auto text-xs text-muted tabular-nums">
                {Math.round(sec.earned)}/{sec.weight}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

function EnrolmentCard({ s }: { s: AdminStudent }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<EnrolmentDraft>(EMPTY_ENROLMENT);
  const action = useStudentAction(s.studentId);
  const toast = useToast();
  const start = () => {
    setDraft({ learnerType: s.learnerType, programCode: s.program?.code ?? '', cohort: s.cohort ?? '', batchYear: s.batchYear ? String(s.batchYear) : '' });
    setEditing(true);
  };
  return (
    <Card>
      <CardHeader title="HiLabs enrolment" description="Learners cannot change these themselves." />
      <div className="space-y-4 px-5 pb-5">
        {editing ? (
          <>
            <ErrorAlert error={action.error} />
            <EnrolmentFields value={draft} onChange={setDraft} />
            <div className="flex gap-2">
              <Button
                loading={action.isPending}
                onClick={() =>
                  action.mutate({ type: 'enrolment', enrolment: toEnrolment(draft) }, {
                    onSuccess: () => {
                      toast('Enrolment corrected');
                      setEditing(false);
                    },
                  })
                }
              >
                Save enrolment
              </Button>
              <Button variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </>
        ) : (
          <>
            <KeyValue
              items={[
                ['Learner type', label(s.learnerType)],
                ['Programme', s.program ? `${s.program.code} · ${s.program.name}` : '—'],
                ['Cohort', s.cohort ?? '—'],
                ['Batch year', s.batchYear ?? '—'],
              ]}
            />
            <Button variant="outline" onClick={start}>
              Correct enrolment
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}

function AccountCard({ s }: { s: AdminStudent }) {
  const [reason, setReason] = useState('');
  const action = useStudentAction(s.studentId);
  const toast = useToast();
  const act = (a: StudentAction, msg: string) => action.mutate(a, { onSuccess: () => toast(msg) });
  const deactivated = s.status === 'DEACTIVATED';
  return (
    <Card>
      <CardHeader title="Account" description="Deactivating signs the learner out and hides them from companies." />
      <div className="space-y-3 px-5 pb-5">
        <ErrorAlert error={action.error} />
        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (optional)" aria-label="Reason" />
        {deactivated ? (
          <Button variant="outline" loading={action.isPending} onClick={() => act({ type: 'reactivate', reason: reason.trim() || undefined }, 'Learner reactivated')}>
            Reactivate account
          </Button>
        ) : (
          <Button variant="danger" loading={action.isPending} onClick={() => act({ type: 'deactivate', reason: reason.trim() || undefined }, 'Learner deactivated')}>
            Deactivate account
          </Button>
        )}
      </div>
    </Card>
  );
}

function ApplicationHistory({ studentId }: { studentId: string }) {
  const list = useAdminStudentApplications(studentId);
  const { me } = useSession();
  const isMaster = me?.role === 'MASTER_ADMIN';
  return (
    <Card>
      <CardHeader title="Application history" actions={<Badge>Read only</Badge>} />
      <ErrorAlert error={list.error} className="mx-5 mb-4" />
      {list.isLoading ? (
        <PageLoader />
      ) : !list.items.length ? (
        <p className="px-5 pb-5 text-sm text-muted">No applications at companies you can see.</p>
      ) : (
        <Table head={['Role', 'Company', 'Applied', 'Stage', '']}>
          {list.items.map((a) => (
            <tr key={a.id}>
              <td className="px-4 py-3 font-medium">
                <Link href={routes.admin.placement(a.id)} className="hover:text-brand">
                  {a.job.title}
                </Link>
              </td>
              <td className="px-4 py-3">{a.company.name}</td>
              <td className="px-4 py-3 text-muted">{formatDate(a.appliedAt)}</td>
              <td className="px-4 py-3">
                <StageBadge stage={a.stage} />
              </td>
              <td className="px-4 py-3 text-right">
                {isMaster && (
                  <Link href={routes.admin.newOverride('APPLICATION', a.id)} className="inline-flex items-center gap-1 text-xs font-medium text-danger hover:underline">
                    <ShieldAlert className="size-3.5" /> Override
                  </Link>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
      <LoadMore hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()} />
    </Card>
  );
}

function ReapplyException({ studentId }: { studentId: string }) {
  const apps = useAdminStudentApplications(studentId);
  const grants = useReapplyGrants(studentId);
  const [jobId, setJobId] = useState('');
  const [reason, setReason] = useState('');
  const action = useStudentAction(studentId);
  const toast = useToast();
  // A reapply exception only matters for a job whose application is closed.
  const closed = apps.items.filter((a) => a.stage === 'WITHDRAWN' || a.stage === 'REJECTED');
  const jobTitle = (id: string) => apps.items.find((a) => a.job.id === id)?.job.title ?? id;

  return (
    <Card>
      <CardHeader title="Reapply exception" description="Let the learner apply once more to a job they withdrew from or were rejected for. Used once; lapses after 14 days." />
      <div className="space-y-4 px-5 pb-5">
        <ErrorAlert error={action.error} />
        {closed.length ? (
          <>
            <Field label="Job" required>
              <Select value={jobId} onChange={(e) => setJobId(e.target.value)}>
                <option value="">Select a closed application…</option>
                {closed.map((a) => (
                  <option key={a.id} value={a.job.id}>
                    {a.job.title} · {a.company.name} · {label(a.stage)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Reason" required hint={`${reason.trim().length} / 10 characters minimum`}>
              <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} />
            </Field>
            <Button
              disabled={!jobId || reason.trim().length < 10}
              loading={action.isPending}
              onClick={() =>
                action.mutate({ type: 'reapply', jobId, reason: reason.trim() }, {
                  onSuccess: () => {
                    toast('Reapply exception granted');
                    setJobId('');
                    setReason('');
                    void grants.refetch();
                  },
                })
              }
            >
              Grant reapply exception
            </Button>
          </>
        ) : (
          <Alert tone="info">The learner has no withdrawn or rejected applications, so there is nothing to reopen.</Alert>
        )}
        {!!grants.data?.data.length && (
          <div>
            <div className="mb-2 text-[13px] font-semibold">Granted exceptions</div>
            <ul className="space-y-1.5 text-sm">
              {grants.data.data.map((g) => (
                <li key={g.grantId} className="flex flex-wrap justify-between gap-2">
                  <span>{jobTitle(g.jobId)}</span>
                  <span className="text-muted">{g.used ? `Used ${formatDate(g.usedAt)}` : `Expires ${formatDate(g.expiresAt)}`}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Card>
  );
}

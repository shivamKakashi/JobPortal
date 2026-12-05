'use client';

import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { Copy, Lock, Rocket, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { ErrorAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { PageLoader } from '@/components/ui/spinner';
import { Tabs } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { routes } from '@/config/routes';
import { ApplicantPipeline } from '@/features/applications/components/applicant-pipeline';
import { useCompany } from '@/features/companies/hooks/use-company';
import { deadlineText, experienceText, formatDate, label } from '@/lib/utils/format';
import { JOB_STATUS_TONE } from '../lib/options';
import { useCompanyJob, useJobAction, useUpdateJob, type JobAction } from '../queries';
import { JobForm } from './job-form';

/** /company/[companyId]/jobs/[jobId]: applicants and the editable job, with publish/close/copy/delete. */
export function CompanyJobScreen() {
  const { jobId } = useParams<{ jobId: string }>();
  const { companyId } = useCompany();
  const job = useCompanyJob(companyId, jobId);
  const action = useJobAction(companyId, jobId);
  const update = useUpdateJob(companyId, jobId);
  const [chosenTab, setTab] = useState<'applicants' | 'edit' | null>(null);
  const [confirm, setConfirm] = useState<'publish' | 'close' | 'delete' | null>(null);
  const [closeReason, setCloseReason] = useState('');
  const toast = useToast();
  const router = useRouter();

  if (job.isLoading) return <PageLoader />;
  if (!job.data) return <ErrorAlert error={job.error} />;
  const j = job.data.data;
  const etag = job.data.etag;
  const tab = chosenTab ?? (j.status === 'DRAFT' ? 'edit' : 'applicants');
  const busy = action.isPending;

  function run(a: JobAction, message: string) {
    action.mutate(a, {
      onSuccess: (result) => {
        toast(message);
        setConfirm(null);
        if (a.type === 'copy' && result) router.push(routes.company.job(companyId, result.id));
        if (a.type === 'delete') router.push(routes.company.jobs(companyId));
      },
    });
  }

  return (
    <>
      <PageHeader
        back={{ href: routes.company.jobs(companyId), label: 'Jobs' }}
        eyebrow={
          <span className="inline-flex items-center gap-2">
            Job <Badge tone={JOB_STATUS_TONE[j.status]}>{label(j.status)}</Badge>
          </span>
        }
        title={j.title}
        description={`${label(j.employmentType)} · ${label(j.workMode)} · ${j.locations.join(', ') || 'Any location'} · ${
          j.status === 'PUBLISHED' ? deadlineText(j.applicationDeadline) : `deadline ${formatDate(j.applicationDeadline)}`
        }`}
        actions={
          <>
            {j.status === 'DRAFT' && (
              <>
                <Button variant="ghost" className="text-danger" onClick={() => setConfirm('delete')}>
                  <Trash2 className="size-4" /> Delete
                </Button>
                <Button onClick={() => setConfirm('publish')}>
                  <Rocket className="size-4" /> Publish
                </Button>
              </>
            )}
            {j.status === 'PUBLISHED' && (
              <Button variant="outline" onClick={() => setConfirm('close')}>
                <Lock className="size-4" /> Close job
              </Button>
            )}
            <Button variant="outline" loading={busy && !confirm} onClick={() => run({ type: 'copy' }, 'Copied as a new draft')}>
              <Copy className="size-4" /> Duplicate
            </Button>
          </>
        }
      />
      <ErrorAlert error={action.error} className="mb-4" />

      <Tabs
        tabs={[
          { value: 'applicants', label: `Applicants (${j.applicationCounts?.total ?? 0})` },
          { value: 'edit', label: 'Job details' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'applicants' ? (
        <ApplicantPipeline companyId={companyId} job={j} />
      ) : (
        <JobForm
          key={etag ?? j.updatedAt}
          job={j}
          submitLabel="Save changes"
          onSubmit={async (values) => {
            await update.mutateAsync({ body: values, etag });
            toast('Job saved');
          }}
        />
      )}

      <Modal
        open={confirm === 'publish'}
        onClose={() => setConfirm(null)}
        title="Publish this job?"
        description="Eligible HiLabs learners can see and apply to it straight away."
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button loading={busy} onClick={() => run({ type: 'publish' }, 'Job published')}>
              Publish
            </Button>
          </>
        }
      >
        <ul className="space-y-1.5 text-sm text-muted">
          <li>• Deadline: {formatDate(j.applicationDeadline)}</li>
          <li>• Skills: {j.skills.length ? j.skills.map((s) => s.name).join(', ') : <span className="text-danger">add at least one</span>}</li>
          <li>• Minimum experience: {j.minExperienceMonths ? experienceText(j.minExperienceMonths) : 'none'}</li>
        </ul>
      </Modal>
      <Modal
        open={confirm === 'close'}
        onClose={() => setConfirm(null)}
        title="Close this job?"
        description="Students can no longer apply. Existing applicants stay in your pipeline."
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button variant="dark" loading={busy} onClick={() => run({ type: 'close', reason: closeReason.trim() || undefined }, 'Job closed')}>
              Close job
            </Button>
          </>
        }
      >
        <Field label="Reason" hint="Optional, for your team">
          <Input value={closeReason} onChange={(e) => setCloseReason(e.target.value)} maxLength={500} placeholder="Positions filled" />
        </Field>
      </Modal>
      <Modal
        open={confirm === 'delete'}
        onClose={() => setConfirm(null)}
        title="Delete this draft?"
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button variant="danger" loading={busy} onClick={() => run({ type: 'delete' }, 'Draft deleted')}>
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">Only drafts can be deleted. This cannot be undone.</p>
      </Modal>
    </>
  );
}

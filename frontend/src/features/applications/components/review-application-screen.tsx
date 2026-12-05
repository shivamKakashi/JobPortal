'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { CheckCircle2, CircleAlert, FileText } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Field, Select, Textarea } from '@/components/ui/input';
import { PageLoader } from '@/components/ui/spinner';
import { routes } from '@/config/routes';
import { CompanyMark } from '@/features/jobs/components/company-mark';
import { useJob } from '@/features/jobs/queries';
import { useProfileCompletion, useResumes } from '@/features/student-profile/queries';
import { isApiError } from '@/lib/api/errors';
import { cn } from '@/lib/utils/cn';
import { formatDate, formatDateTime } from '@/lib/utils/format';
import { useApply } from '../queries';
import type { StudentApplication } from '../types';

const MAX_COVER = 5000;

/**
 * /jobs/[jobId]/apply (Figma "Review application"): the readiness checks, the resume to submit,
 * an optional cover letter, then the submitted state.
 */
export function ReviewApplicationScreen() {
  const { jobId } = useParams<{ jobId: string }>();
  const job = useJob(jobId);
  const completion = useProfileCompletion();
  const resumes = useResumes();
  const apply = useApply(jobId);
  const [resumeId, setResumeId] = useState('');
  const [choosing, setChoosing] = useState(false);
  const [coverLetter, setCoverLetter] = useState('');
  const [now] = useState(() => Date.now());
  const [submitted, setSubmitted] = useState<StudentApplication | null>(null);

  if (job.isLoading || resumes.isLoading) return <PageLoader />;
  if (!job.data) {
    return (
      <>
        <PageHeader title="Job not available" back={{ href: routes.student.jobs, label: 'Discover jobs' }} />
        <Alert tone="warning">This job is closed, was removed, or is not open to your programme or batch.</Alert>
      </>
    );
  }
  const j = job.data.data;
  const c = completion.data?.data;
  const ready = (resumes.data?.data ?? []).filter((r) => r.fileStatus === 'READY' && r.virusScanStatus === 'CLEAN');
  const current = ready.find((r) => r.current);
  const chosen = ready.find((r) => r.resumeId === (resumeId || current?.resumeId));
  const open = new Date(j.applicationDeadline).getTime() >= now;
  const checks = [
    { ok: !c || c.percentage >= c.thresholds.apply, text: c ? `Profile ${c.percentage}%` : 'Profile' },
    { ok: !!chosen, text: chosen ? 'Resume clean' : 'No clean resume' },
    { ok: open, text: open ? 'Job open' : 'Job closed' },
  ];
  const back = { href: routes.student.job(j.id), label: j.title };

  if (submitted || j.application) {
    const id = submitted?.id ?? j.application!.applicationId;
    return (
      <>
        <PageHeader back={back} eyebrow="My workspace / Discover jobs" title="Application submitted" />
        <Card className="max-w-2xl p-6">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-success" />
            <div>
              <h2 className="text-lg font-semibold text-ink">
                {j.title} · {j.company.name}
              </h2>
              <p className="mt-1 text-sm text-muted">
                The company now sees your application, the resume you chose and a snapshot of your profile as it was today. You will be notified when your stage changes.
              </p>
              <Button href={routes.student.application(id)} className="mt-5">
                Track application
              </Button>
            </div>
          </div>
        </Card>
        <p className="mt-4 max-w-2xl text-xs text-muted">
          You cannot apply while your profile is below {c?.thresholds.apply ?? 50}% or while a new resume is still being scanned. Applications already sent are not affected.
        </p>
      </>
    );
  }

  const submit = () =>
    apply.mutate(
      { ...(chosen ? { resumeId: chosen.resumeId } : {}), ...(coverLetter.trim() ? { coverLetter: coverLetter.trim() } : {}) },
      { onSuccess: setSubmitted },
    );

  return (
    <>
      <PageHeader back={back} eyebrow="My workspace / Discover jobs" title="Review application" description="Check what the company will receive, then submit." />
      <div className="max-w-3xl space-y-6">
        <Card className="p-5">
          <div className="flex items-start gap-4">
            <CompanyMark name={j.company.name} verified={j.company.domainVerified} />
            <div className="min-w-0">
              <h2 className="text-lg font-semibold text-ink">{j.title}</h2>
              <p className="text-sm text-muted">
                {j.company.name} · apply before {formatDateTime(j.applicationDeadline)}
              </p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 rounded-md bg-success-50 px-4 py-3 text-sm">
            {checks.map((k) => (
              <span key={k.text} className={cn('inline-flex items-center gap-1.5 font-medium', k.ok ? 'text-success' : 'text-danger')}>
                {k.ok ? <CheckCircle2 className="size-4" /> : <CircleAlert className="size-4" />} {k.text}
              </span>
            ))}
          </div>
        </Card>

        <ApplyError error={apply.error} />

        <Card>
          <CardHeader title="Resume to submit" />
          <div className="space-y-3 px-5 pb-5">
            {!ready.length ? (
              <Alert tone="warning" title="You need a resume">
                Upload a resume and wait for its virus check to finish.{' '}
                <Link href={routes.student.profileTab('resumes')} className="font-medium underline">
                  Add a resume
                </Link>
              </Alert>
            ) : (
              <>
                <div className="flex items-center gap-3 rounded-md border border-line px-4 py-3">
                  <FileText className="size-5 text-brand" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{chosen?.label ?? chosen?.filename}</div>
                    <div className="truncate text-xs text-muted">
                      {chosen?.filename}
                      {chosen?.current ? ' · current resume' : ''}
                    </div>
                  </div>
                </div>
                {choosing ? (
                  <Field label="Choose another resume">
                    <Select value={chosen?.resumeId ?? ''} onChange={(e) => setResumeId(e.target.value)}>
                      {ready.map((r) => (
                        <option key={r.resumeId} value={r.resumeId}>
                          {r.label ? `${r.label} · ` : ''}
                          {r.filename}
                          {r.current ? ' (current)' : ''}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : (
                  ready.length > 1 && (
                    <Button variant="ghost" size="sm" onClick={() => setChoosing(true)}>
                      Choose another resume
                    </Button>
                  )
                )}
              </>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Cover letter · optional" />
          <div className="px-5 pb-5">
            <Field label="Why are you a good fit?" hint={`${coverLetter.length.toLocaleString()} / ${MAX_COVER.toLocaleString()}`}>
              <Textarea rows={7} maxLength={MAX_COVER} value={coverLetter} onChange={(e) => setCoverLetter(e.target.value)} />
            </Field>
          </div>
        </Card>

        <Alert tone="info">
          The company receives a snapshot of your profile as it is now. Later profile edits do not change applications you have already sent. Your email and phone stay hidden until you are shortlisted.
        </Alert>

        <div className="flex flex-wrap gap-2">
          <Button size="lg" onClick={submit} loading={apply.isPending} disabled={!checks.every((k) => k.ok)}>
            Submit application
          </Button>
          <Button size="lg" variant="ghost" href={routes.student.job(j.id)}>
            Cancel
          </Button>
        </div>
      </div>
    </>
  );
}

function ApplyError({ error }: { error: unknown }) {
  if (!error) return null;
  if (isApiError(error, 'PROFILE_INCOMPLETE')) {
    const missing = (error.body.missingSections as string[] | undefined) ?? [];
    return (
      <Alert tone="warning" title="Your profile is not complete enough to apply">
        {missing.length ? `Still missing: ${missing.join(', ')}. ` : ''}
        <Link href={routes.student.profile} className="font-medium underline">
          Go to my profile
        </Link>
      </Alert>
    );
  }
  if (isApiError(error, 'REAPPLY_COOLDOWN')) {
    return (
      <Alert tone="warning" title="You withdrew from this job recently">
        You can apply again from {formatDate(String(error.body.availableFrom))}. HiLabs can make an exception if you withdrew by mistake.
      </Alert>
    );
  }
  return <ErrorAlert error={error} />;
}

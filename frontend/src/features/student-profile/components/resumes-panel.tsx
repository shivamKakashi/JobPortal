'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { Download, Eye, FileSearch, FileText, Star, Trash2, Upload } from 'lucide-react';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Modal } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { useToast } from '@/components/ui/toast';
import { routes } from '@/config/routes';
import { StageBadge } from '@/features/applications/components/stage-badge';
import { FILE_RULES, isViewable } from '@/features/files/lib/rules';
import { downloadFile, uploadFile, viewFile } from '@/features/files/lib/transfer';
import { isApiError } from '@/lib/api/errors';
import { formatDate, label } from '@/lib/utils/format';
import { useAddResume, useDeleteResume, useMakeResumeCurrent, useParsedResume, useResumes } from '../queries';
import type { Resume, ResumeInUseApplication } from '../types';

/** Resumes tab: upload, make current, view, download, see the parsed text, delete. */
export function ResumesPanel() {
  const q = useResumes();
  const addResume = useAddResume();
  const makeCurrent = useMakeResumeCurrent();
  const deleteResume = useDeleteResume();
  const [status, setStatus] = useState<string | null>(null);
  const [labelText, setLabelText] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [deleteError, setDeleteError] = useState<{ resumeId: string; error: unknown } | null>(null);
  const [parsedFor, setParsedFor] = useState<Resume | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();

  async function upload(file: File) {
    setError(null);
    try {
      const info = await uploadFile(file, 'RESUME', setStatus);
      setStatus('Saving…');
      await addResume.mutateAsync({ fileId: info.fileId, ...(labelText.trim() ? { label: labelText.trim() } : {}) });
      setLabelText('');
      toast('Resume added');
    } catch (err) {
      setError(err);
    } finally {
      setStatus(null);
      if (input.current) input.current.value = '';
    }
  }

  async function act(fn: () => Promise<unknown>, message: string) {
    setError(null);
    try {
      await fn();
      toast(message);
    } catch (err) {
      setError(err);
    }
  }

  async function remove(resumeId: string) {
    setError(null);
    setDeleteError(null);
    try {
      await deleteResume.mutateAsync(resumeId);
      toast('Resume deleted');
    } catch (err) {
      setDeleteError({ resumeId, error: err });
    }
  }

  const resumes = q.data?.data ?? [];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Upload a resume" description={`Worth 10% once it passes the virus scan. ${FILE_RULES.RESUME.label}.`} />
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-end">
          <Field label="Label" className="flex-1" hint="Optional, e.g. “Backend roles”">
            <Input value={labelText} onChange={(e) => setLabelText(e.target.value)} maxLength={100} />
          </Field>
          <input ref={input} type="file" accept={FILE_RULES.RESUME.accept} className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          <Button onClick={() => input.current?.click()} loading={!!status}>
            <Upload className="size-4" /> {status ?? 'Choose file'}
          </Button>
        </div>
        <ErrorAlert error={error} className="mx-5 mb-5" />
      </Card>

      <Card>
        <CardHeader title="My resumes" description="The current resume is used by default when you apply." />
        {q.isLoading ? (
          <PageLoader />
        ) : resumes.length === 0 ? (
          <EmptyState icon={<FileText className="size-5" />} title="No resumes yet">
            Upload a PDF or DOCX to start applying.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {resumes.map((r) => (
              <li key={r.resumeId} className="flex flex-wrap items-center gap-3 px-5 py-4">
                <span className="grid size-10 place-items-center rounded-sm bg-paper text-muted">
                  <FileText className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-medium">{r.label ?? r.filename}</span>
                    {r.current && <Badge tone="dark">Current</Badge>}
                    {r.fileStatus === 'READY' && r.virusScanStatus === 'CLEAN' ? (
                      <Badge tone="green">Checked</Badge>
                    ) : r.fileStatus === 'REJECTED' ? (
                      <Badge tone="red">Rejected</Badge>
                    ) : (
                      <Badge tone="amber">Scanning</Badge>
                    )}
                  </div>
                  <div className="text-xs text-muted">
                    {r.label ? `${r.filename} · ` : ''}added {formatDate(r.createdAt)}
                  </div>
                </div>
                <div className="flex gap-1">
                  {!r.current && r.fileStatus === 'READY' && (
                    <Button variant="ghost" size="sm" onClick={() => act(() => makeCurrent.mutateAsync(r.resumeId), 'Current resume changed')}>
                      <Star className="size-4" /> Make current
                    </Button>
                  )}
                  {isViewable(r.filename) && (
                    <Button variant="ghost" size="sm" onClick={() => viewFile(r.fileId).catch(setError)} aria-label="View" title="View">
                      <Eye className="size-4" />
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" onClick={() => downloadFile(r.fileId).catch(setError)} aria-label="Download" title="Download">
                    <Download className="size-4" />
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setParsedFor(r)} aria-label="Parsed text" title="What we extracted">
                    <FileSearch className="size-4" />
                  </Button>
                  {!r.current && (
                    <Button variant="ghost" size="sm" className="text-danger" onClick={() => remove(r.resumeId)} aria-label="Delete">
                      <Trash2 className="size-4" />
                    </Button>
                  )}
                </div>
                {deleteError?.resumeId === r.resumeId && (
                  <DeleteResumeError error={deleteError.error} onClose={() => setDeleteError(null)} />
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {parsedFor && <ParsedModal resume={parsedFor} onClose={() => setParsedFor(null)} />}
    </div>
  );
}

/** Why a resume can't be deleted: it is the current one, or open applications still use it (linked). */
function DeleteResumeError({ error, onClose }: { error: unknown; onClose: () => void }) {
  if (!isApiError(error, 'RESUME_IN_USE')) {
    return <ErrorAlert error={error} className="basis-full" />;
  }
  const apps = (error.body.applications as ResumeInUseApplication[] | undefined) ?? [];
  return (
    <Alert tone="warning" title="This resume can't be deleted yet" className="basis-full">
      <p>{error.detail}</p>
      {apps.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {apps.map((a) => (
            <li key={a.applicationId} className="flex flex-wrap items-center gap-2">
              <Link href={routes.student.application(a.applicationId)} className="font-medium text-brand hover:underline">
                {a.jobTitle} · {a.companyName}
              </Link>
              <StageBadge stage={a.stage} />
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={onClose} className="mt-2 text-xs font-medium text-muted hover:text-ink">
        Dismiss
      </button>
    </Alert>
  );
}

function ParsedModal({ resume, onClose }: { resume: Resume; onClose: () => void }) {
  const q = useParsedResume(resume.resumeId);
  return (
    <Modal open onClose={onClose} title="What we read from your resume" description={resume.filename} wide>
      {q.isLoading ? (
        <PageLoader />
      ) : q.error ? (
        <Alert tone="info">Resume parsing is not switched on yet. HiLabs is rolling it out later.</Alert>
      ) : q.data ? (
        <div className="space-y-4 text-sm">
          {q.data.data.status !== 'PARSED' && <Alert tone="warning">We could not read text from this file (status: {label(q.data.data.status)}). Scanned images are not supported yet.</Alert>}
          <div className="flex flex-wrap gap-2">
            {(q.data.data.skills ?? []).map((s) => (
              <Badge key={s.skillId} tone="blue">
                {s.name}
              </Badge>
            ))}
          </div>
          <div className="text-xs text-muted">
            {q.data.data.wordCount} words · emails: {q.data.data.emails.join(', ') || '—'} · links: {q.data.data.links.length}
          </div>
          <pre className="max-h-72 overflow-auto rounded-sm bg-paper p-3 font-sans text-[13px] whitespace-pre-wrap">{q.data.data.textPreview}</pre>
        </div>
      ) : null}
    </Modal>
  );
}

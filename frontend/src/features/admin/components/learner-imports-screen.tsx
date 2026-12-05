'use client';

import { useRef, useState } from 'react';
import { Download, FileUp, ListChecks } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table } from '@/components/ui/data-table';
import { Stat } from '@/components/ui/metric-card';
import { routes } from '@/config/routes';
import { FILE_RULES } from '@/features/files/lib/rules';
import { uploadFile } from '@/features/files/lib/transfer';
import { label } from '@/lib/utils/format';
import { EMPTY_ENROLMENT, toEnrolment } from '../lib/enrolment';
import { useImportAllowlist } from '../queries';
import { EnrolmentFields } from './enrolment-fields';

/** The columns the import reads (backend allowlist module). Only email is required. */
const COLUMNS = ['email', 'firstName', 'lastName', 'rollNumber', 'learnerType', 'programCode', 'cohort', 'batchYear'];

/** What to do about each kind of rejected row. */
const FIX: Record<string, string> = {
  INVALID_EMAIL: 'Correct the email address',
  INVALID_LEARNER_TYPE: 'Use ENROLLED or PLACEMENT_SUPPORT',
  PROGRAM_REQUIRED: 'Add a programme code, or set a default programme',
  UNKNOWN_PROGRAM: 'Use a code listed under Programmes',
  PROGRAM_NOT_ALLOWED: 'Leave the programme empty for placement-support learners',
  INVALID_BATCH_YEAR: 'Use a four-digit year',
  MISSING_EMAIL_COLUMN: 'Add an email column (see the template)',
  UNREADABLE_FILE: 'Save the file as UTF-8 CSV and upload it again',
};

function downloadTemplate() {
  const csv = `${COLUMNS.join(',')}\nasha.rao@example.com,Asha,Rao,HL-0001,ENROLLED,FSD,Oct-2026,2027\n`;
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: 'learner-import-template.csv' });
  a.click();
  URL.revokeObjectURL(url);
}

/** /admin/learner-imports (Figma "Import learners"): defaults, CSV upload, then the report. */
export function LearnerImportsScreen() {
  const [file, setFile] = useState<File | null>(null);
  const [defaults, setDefaults] = useState(EMPTY_ENROLMENT);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const input = useRef<HTMLInputElement>(null);
  const importAllowlist = useImportAllowlist();
  const report = importAllowlist.data ?? null;

  async function run() {
    if (!file) return;
    setError(null);
    try {
      const info = await uploadFile(file, 'ALLOWLIST_CSV', setStatus);
      setStatus('Importing…');
      await importAllowlist.mutateAsync({ fileId: info.fileId, ...toEnrolment(defaults) });
    } catch (err) {
      setError(err);
    } finally {
      setStatus(null);
    }
  }

  function reset() {
    importAllowlist.reset();
    setFile(null);
    if (input.current) input.current.value = '';
  }

  return (
    <>
      <PageHeader
        eyebrow="HiLabs HR / Learner allowlist"
        title="Import learners"
        description="Only emails on the allowlist can create a student account. Import a CSV to add many at once."
        actions={
          <Button variant="outline" href={routes.admin.allowlist}>
            <ListChecks className="size-4" /> View allowlist
          </Button>
        }
      />
      <div className="space-y-6">
        <Step n="01" title="Choose enrolment defaults">
          <EnrolmentFields value={defaults} onChange={setDefaults} />
          <Alert tone="info" className="mt-4">
            Defaults fill only the cells a row leaves empty. Values in the CSV always win.
          </Alert>
        </Step>

        <Step n="02" title="Upload allowlist">
          <ErrorAlert error={error} className="mb-4" />
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" onClick={() => input.current?.click()}>
              <FileUp className="size-4" /> Choose CSV
            </Button>
            <Button variant="ghost" onClick={downloadTemplate}>
              <Download className="size-4" /> Download template
            </Button>
            <span className="text-sm text-muted">{file ? `${file.name} · ${(file.size / 1024).toFixed(0)} KB` : FILE_RULES.ALLOWLIST_CSV.label}</span>
          </div>
          <input
            ref={input}
            type="file"
            accept={FILE_RULES.ALLOWLIST_CSV.accept}
            className="hidden"
            onChange={(e) => {
              importAllowlist.reset();
              setFile(e.target.files?.[0] ?? null);
            }}
          />
          <p className="mt-3 text-xs text-muted">
            Columns: <code className="font-mono">{COLUMNS.join(', ')}</code>. Only email is required.
          </p>
          <div className="mt-5">
            <Button onClick={run} disabled={!file || !!report} loading={!!status}>
              {status ?? 'Import learners'}
            </Button>
          </div>
        </Step>

        {report && (
          <Step n="03" title={report.status === 'PROCESSING' ? 'Import still running' : `Import ${label(report.status).toLowerCase()}`}>
            <div className="grid gap-3 sm:grid-cols-4">
              <Stat label="Rows" value={report.totalRows ?? 0} />
              <Stat label="Added" value={report.added ?? 0} />
              <Stat label="Duplicates" value={report.duplicates ?? 0} />
              <Stat label="Invalid" value={report.invalid ?? 0} />
            </div>
            {report.status === 'PROCESSING' && (
              <Alert tone="info" className="mt-4">
                Large files keep importing in the background. Check the allowlist in a few minutes.
              </Alert>
            )}
            {!!report.errors?.length && (
              <div className="mt-6">
                <h3 className="mb-3 text-base font-semibold">Rows needing correction</h3>
                <div className="overflow-hidden rounded-lg border border-line">
                  <Table head={['Row', 'Email', 'Problem', 'Action']}>
                    {report.errors.map((e) => (
                      <tr key={`${e.row}-${e.code}`}>
                        <td className="px-4 py-3 tabular-nums">{e.row}</td>
                        <td className="px-4 py-3">{e.email ?? '—'}</td>
                        <td className="px-4 py-3 text-danger">{label(e.code)}</td>
                        <td className="px-4 py-3 text-muted">{FIX[e.code] ?? 'Fix the row and import it again'}</td>
                      </tr>
                    ))}
                  </Table>
                </div>
              </div>
            )}
            <div className="mt-6 flex flex-wrap gap-2">
              <Button href={routes.admin.allowlist}>View allowlist</Button>
              <Button variant="outline" onClick={reset}>
                Import another file
              </Button>
            </div>
          </Step>
        )}

        <Alert tone="info">
          An allowlist entry is Pending until the learner activates their account, then Activated. Revoked entries can no longer register.
        </Alert>
      </div>
    </>
  );
}

function Step({ n, title, children }: { n: string; title: string; children: React.ReactNode }) {
  return (
    <Card className="p-5 sm:p-6">
      <div className="mb-4 flex items-center gap-3">
        <span className="grid size-9 place-items-center rounded-md bg-brand-50 text-sm font-semibold text-brand">{n}</span>
        <h2 className="text-lg font-semibold text-ink">{title}</h2>
      </div>
      {children}
    </Card>
  );
}

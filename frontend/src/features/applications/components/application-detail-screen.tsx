'use client';

import { useParams } from 'next/navigation';
import { useState } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { KeyValue } from '@/components/ui/key-value';
import { PageLoader } from '@/components/ui/spinner';
import { routes } from '@/config/routes';
import { formatDateTime, label } from '@/lib/utils/format';
import { TERMINAL } from '../lib/stages';
import { useApplication } from '../queries';
import { StageTrack } from './stage-track';
import { Timeline } from './timeline';
import { WithdrawDialog } from './withdraw-dialog';

/** /applications/[applicationId]: progress, history and the withdraw action. */
export function ApplicationDetailScreen() {
  const { applicationId } = useParams<{ applicationId: string }>();
  const q = useApplication(applicationId);
  const [withdrawOpen, setWithdrawOpen] = useState(false);

  if (q.isLoading) return <PageLoader />;
  if (!q.data) return <ErrorAlert error={q.error} />;
  const a = q.data.data;
  const canWithdraw = !TERMINAL.includes(a.stage);

  return (
    <>
      <PageHeader
        back={{ href: routes.student.applications, label: 'My applications' }}
        eyebrow={a.job.companyName ?? 'Application'}
        title={a.job.title}
        description={`Applied ${formatDateTime(a.appliedAt)}`}
        actions={
          <>
            <Button href={routes.student.job(a.jobId)} variant="outline">
              View job
            </Button>
            {canWithdraw && (
              <Button variant="danger" onClick={() => setWithdrawOpen(true)}>
                Withdraw
              </Button>
            )}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          <Card accent className="p-6">
            <div className="mb-5 text-xs font-medium tracking-wide text-muted uppercase">Progress</div>
            <StageTrack stage={a.stage} />
            {a.stage === 'OFFERED' && (
              <Alert tone="success" className="mt-5" title="You have an offer">
                The company will contact you with details. If you decide not to take it, withdraw and choose “Offer declined”.
              </Alert>
            )}
            {a.stage === 'HIRED' && (
              <Alert tone="success" className="mt-5" title="Congratulations, you were hired!">
                This application is complete.
              </Alert>
            )}
          </Card>

          <Card>
            <CardHeader title="History" description="Messages from the recruiter appear here." />
            <div className="px-6 py-5">
              <Timeline events={(a.history ?? []).map((h) => ({ to: h.to, at: h.at, message: h.message }))} />
            </div>
          </Card>
        </div>

        <aside className="space-y-4">
          <Card className="p-5">
            <KeyValue
              items={[
                ['Stage', label(a.stage)],
                ['Last update', formatDateTime(a.updatedAt)],
                ...(a.withdrawalReason ? ([['Withdrawal reason', label(a.withdrawalReason)]] as [string, string][]) : []),
                ...(a.closedAt ? ([['Closed', formatDateTime(a.closedAt)]] as [string, string][]) : []),
              ]}
            />
          </Card>
          {a.coverLetter && (
            <Card>
              <CardHeader title="Your cover letter" />
              <p className="px-5 py-4 text-sm whitespace-pre-line text-ink/85">{a.coverLetter}</p>
            </Card>
          )}
        </aside>
      </div>

      {withdrawOpen && <WithdrawDialog open onClose={() => setWithdrawOpen(false)} application={a} />}
    </>
  );
}

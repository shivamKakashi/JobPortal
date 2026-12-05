'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Eye, Lock, Mail, Phone } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { ErrorAlert } from '@/components/ui/alert';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { PageLoader } from '@/components/ui/spinner';
import { useToast } from '@/components/ui/toast';
import { routes } from '@/config/routes';
import { useCompany } from '@/features/companies/hooks/use-company';
import { viewFile } from '@/features/files/lib/transfer';
import { useCompanyJob } from '@/features/jobs/queries';
import { ProfileView } from '@/features/student-profile/components/profile-view';
import { label, timeAgo } from '@/lib/utils/format';
import { useCandidate } from '../queries';
import type { QualificationReason } from '../types';
import { MoveStagePanel } from './move-stage-panel';
import { NoteList } from './note-list';
import { StageBadge } from './stage-badge';
import { StageTrack } from './stage-track';
import { Timeline } from './timeline';

function reasonText(r: QualificationReason) {
  if (r.code === 'MISSING_SKILL') return `Missing required skill: ${r.skill}`;
  if (r.code === 'EXPERIENCE_BELOW_MINIMUM') return `Experience ${r.months ?? 0} of ${r.requiredMonths ?? '?'} months required`;
  return label(r.code);
}

/** /company/[companyId]/applications/[applicationId]: one applicant, as the recruiter sees them. */
export function CandidateScreen() {
  const { applicationId } = useParams<{ applicationId: string }>();
  const { companyId, company } = useCompany();
  const q = useCandidate(companyId, applicationId);
  const job = useCompanyJob(companyId, q.data?.data.jobId ?? null);

  if (q.isLoading) return <PageLoader />;
  if (!q.data) return <ErrorAlert error={q.error} />;
  const a = q.data.data;
  const s = a.snapshot;
  const name = `${s.firstName} ${s.lastName}`;
  const revealStage = company.data?.data.contactRevealStage ?? 'SHORTLISTED';

  return (
    <>
      <PageHeader
        back={{ href: routes.company.job(companyId, a.jobId), label: job.data ? job.data.data.title : 'Job' }}
        title={
          <span className="flex items-center gap-3">
            <Avatar name={name} />
            {name}
          </span>
        }
        description={s.headline ?? undefined}
        actions={
          <>
            <Badge tone={a.qualification.status === 'QUALIFIED' ? 'green' : 'neutral'}>{a.qualification.status === 'QUALIFIED' ? 'Qualified' : 'Not qualified'}</Badge>
            <StageBadge stage={a.stage} />
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-6">
          <Card accent className="p-5">
            <StageTrack stage={a.stage} />
          </Card>

          <Card>
            <CardHeader title="Qualification" description={`Checked ${timeAgo(a.qualification.computedAt)} against the job’s required skills and minimum experience. Informational only.`} />
            <div className="p-5">
              {a.qualification.reasons.length === 0 ? (
                <p className="text-sm text-success">Meets every required skill and the experience minimum.</p>
              ) : (
                <ul className="space-y-1.5 text-sm">
                  {a.qualification.reasons.map((r, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="mt-1.5 size-1.5 shrink-0 bg-danger" />
                      {reasonText(r)}
                    </li>
                  ))}
                </ul>
              )}
              {a.matchScore != null && (
                <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-4 text-sm">
                  <span>
                    Match score <strong className="text-lg">{a.matchScore}</strong>/100
                  </span>
                  {a.matchBreakdown &&
                    Object.entries(a.matchBreakdown).map(([k, v]) => (
                      <Badge key={k}>
                        {label(k)} {v}
                      </Badge>
                    ))}
                </div>
              )}
            </div>
          </Card>

          {a.coverLetter && (
            <Card>
              <CardHeader title="Cover letter" />
              <p className="px-5 py-4 text-sm whitespace-pre-line text-ink/85">{a.coverLetter}</p>
            </Card>
          )}

          <div>
            <h2 className="mb-3 text-xs font-semibold tracking-wider text-muted uppercase">Profile at the time of applying</h2>
            <ProfileView p={s} />
          </div>
        </div>

        <aside className="space-y-4">
          {/* Keyed by stage so its choices reset to the new next stages after a move. */}
          <MoveStagePanel key={a.stage} companyId={companyId} application={a} etag={q.data.etag} />

          <Card className="p-5">
            <div className="mb-3 text-xs font-semibold tracking-wide text-muted uppercase">Contact</div>
            {a.contact ? (
              <div className="space-y-2 text-sm">
                <a href={`mailto:${a.contact.email}`} className="flex items-center gap-2 text-brand hover:underline">
                  <Mail className="size-4" /> {a.contact.email}
                </a>
                {a.contact.phone && (
                  <a href={`tel:${a.contact.phone}`} className="flex items-center gap-2 text-brand hover:underline">
                    <Phone className="size-4" /> {a.contact.phone}
                  </a>
                )}
              </div>
            ) : (
              <p className="flex gap-2 text-sm text-muted">
                <Lock className="mt-0.5 size-4 shrink-0" /> Email and phone unlock when you move this applicant to {label(revealStage)}.
              </p>
            )}
            {a.resume && <ResumeButton fileId={a.resume.fileId} filename={a.resume.filename} />}
            <Link href={routes.company.talentProfile(companyId, a.studentId)} className="mt-3 block text-sm font-medium text-brand hover:underline">
              View current profile
            </Link>
          </Card>

          <NoteList companyId={companyId} applicationId={a.id} />

          <Card>
            <CardHeader title="History" />
            <div className="px-6 py-5">
              <Timeline events={a.history.map((h) => ({ to: h.to, at: h.at, message: h.messageToCandidate, by: h.byName, reason: h.reasonCode }))} />
            </div>
          </Card>
        </aside>
      </div>
    </>
  );
}

function ResumeButton({ fileId, filename }: { fileId: string; filename: string }) {
  const toast = useToast();
  return (
    <Button variant="outline" className="mt-4 w-full justify-start" onClick={() => viewFile(fileId).catch((e: Error) => toast(e.message, 'error'))}>
      <Eye className="size-4" /> <span className="truncate">{filename}</span>
    </Button>
  );
}

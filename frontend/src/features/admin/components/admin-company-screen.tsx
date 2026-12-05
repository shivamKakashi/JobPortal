'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { CheckCircle2, Globe, PauseCircle, PlayCircle, ShieldAlert, XCircle } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { KeyValue } from '@/components/ui/key-value';
import { PageLoader } from '@/components/ui/spinner';
import { useToast } from '@/components/ui/toast';
import { routes } from '@/config/routes';
import { useSession } from '@/features/auth/components/auth-provider';
import { CompanyStatusBadge } from '@/features/companies/components/company-status';
import { formatDateTime, label } from '@/lib/utils/format';
import { useAdminCompany, useVerifyDomain } from '../queries';
import { CompanyAssignmentCard } from './company-assignment-card';
import { CompanyDecisionDialog, type DecisionKind } from './company-decision-dialog';
import { CompanyPermissionsCard } from './company-permissions-card';

/** /admin/companies/[companyId]: review, domains, members, permissions, assignment and overrides. */
export function AdminCompanyScreen() {
  const { companyId } = useParams<{ companyId: string }>();
  const { me } = useSession();
  const q = useAdminCompany(companyId);
  const verify = useVerifyDomain(companyId);
  const [decision, setDecision] = useState<DecisionKind | null>(null);
  const toast = useToast();
  const isMaster = me?.role === 'MASTER_ADMIN';

  if (q.isLoading) return <PageLoader />;
  if (!q.data) return <ErrorAlert error={q.error} />;
  const c = q.data.data;

  const verifyDomain = (domainId: string) => verify.mutate(domainId, { onSuccess: () => toast('Domain verified') });

  return (
    <>
      <PageHeader
        back={{ href: routes.admin.companies, label: 'Companies' }}
        eyebrow={
          <span className="inline-flex items-center gap-2">
            Company <CompanyStatusBadge status={c.status} />
          </span>
        }
        title={c.name}
        description={[c.industry, c.location, c.website].filter(Boolean).join(' · ') || undefined}
        actions={
          <>
            {c.status === 'IN_REVIEW' && (
              <>
                <Button variant="outline" className="text-danger" onClick={() => setDecision('reject')}>
                  <XCircle className="size-4" /> Reject
                </Button>
                <Button onClick={() => setDecision('approve')}>
                  <CheckCircle2 className="size-4" /> Approve
                </Button>
              </>
            )}
            {c.status === 'ACTIVE' && (
              <Button variant="outline" className="text-danger" onClick={() => setDecision('suspend')}>
                <PauseCircle className="size-4" /> Suspend
              </Button>
            )}
            {c.status === 'SUSPENDED' && (
              <Button onClick={() => setDecision('reactivate')}>
                <PlayCircle className="size-4" /> Reactivate
              </Button>
            )}
          </>
        }
      />
      <ErrorAlert error={verify.error} className="mb-4" />
      {c.status === 'IN_REVIEW' && (
        <Alert tone="info" title="Waiting for your review" className="mb-6">
          Check the website, LinkedIn page and GSTIN, then approve or reject. The company admin is emailed either way.
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader title="Details" />
            <div className="p-5">
              <KeyValue
                items={[
                  ['Website', c.website ? <a href={c.website} target="_blank" rel="noreferrer" className="text-brand hover:underline">{c.website}</a> : null],
                  ['LinkedIn', c.linkedinUrl ? <a href={c.linkedinUrl} target="_blank" rel="noreferrer" className="text-brand hover:underline">Open</a> : null],
                  ['GSTIN', c.gstin],
                  ['Location', c.location],
                  ['Onboarding', c.onboardingRoute === 'INVITE_LINK' ? 'Invitation link (route A)' : 'Created by HiLabs (route B)'],
                  ['Pre-approved', c.preApproved ? 'Yes' : 'No'],
                  ['Created', formatDateTime(c.createdAt)],
                  ['Last decision', c.decidedAt ? formatDateTime(c.decidedAt) : null],
                  ['Status reason', c.statusReason ?? c.decisionReason],
                ]}
              />
              {c.description && <p className="mt-4 border-t border-line pt-4 text-sm text-ink/80">{c.description}</p>}
            </div>
          </Card>

          <Card>
            <CardHeader title="Background check" />
            <div className="flex flex-wrap gap-2 p-5">
              {(['websiteChecked', 'linkedinChecked', 'gstinChecked'] as const).map((k) => (
                <Badge key={k} tone={c.verificationChecklist?.[k] ? 'green' : 'neutral'}>
                  {c.verificationChecklist?.[k] ? '✓' : '—'} {label(k.replace('Checked', ''))}
                </Badge>
              ))}
              {c.verificationNote && <p className="mt-2 w-full text-sm text-muted">“{c.verificationNote}”</p>}
            </div>
          </Card>

          <Card>
            <CardHeader title="Email domains" description="Verify a domain after checking it belongs to the company." />
            <ul className="divide-y divide-line">
              {(c.domains ?? []).length === 0 && <li className="px-5 py-4 text-sm text-muted">No domains registered.</li>}
              {c.domains?.map((d) => (
                <li key={d.domainId} className="flex items-center gap-3 px-5 py-3 text-sm">
                  <Globe className="size-4 text-muted" />
                  <span className="flex-1 font-medium">{d.domain}</span>
                  {d.verified ? (
                    <Badge tone="blue">Verified</Badge>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => verifyDomain(d.domainId)}>
                      Mark verified
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <CardHeader title="Members" />
            <ul className="divide-y divide-line">
              {(c.members ?? []).length === 0 && <li className="px-5 py-4 text-sm text-muted">No members yet.</li>}
              {c.members?.map((m) => (
                <li key={m.userId} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{m.name}</div>
                    <div className="text-xs text-muted">{m.email}</div>
                  </div>
                  <Badge tone={m.role === 'COMPANY_ADMIN' ? 'dark' : 'neutral'}>{label(m.role)}</Badge>
                  <Badge tone={m.status === 'ACTIVE' ? 'green' : 'neutral'}>{label(m.status)}</Badge>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <aside className="space-y-6">
          <CompanyPermissionsCard company={c} etag={q.data.etag} />
          {isMaster && <CompanyAssignmentCard company={c} />}
          {isMaster && (
            <Card>
              <CardHeader title="Override" description="Change this company, one of its jobs or a member outside the normal rules. Audited; the company is notified." />
              <div className="px-5 pb-5">
                <Button variant="outline" className="w-full" href={routes.admin.newOverride('COMPANY', companyId)}>
                  <ShieldAlert className="size-4" /> Start an audited override
                </Button>
              </div>
            </Card>
          )}
        </aside>
      </div>

      {decision && <CompanyDecisionDialog kind={decision} company={c} onClose={() => setDecision(null)} />}
    </>
  );
}

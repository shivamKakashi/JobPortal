'use client';

import Link from 'next/link';
import { Building2, ChevronRight, GraduationCap, Mail, Upload } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Stat } from '@/components/ui/metric-card';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { routes } from '@/config/routes';
import { useSession } from '@/features/auth/components/auth-provider';
import { CompanyStatusBadge } from '@/features/companies/components/company-status';
import { formatDateTime, label, timeAgo } from '@/lib/utils/format';
import { useAdminCompanies, useMetrics } from '../queries';

/** /admin: platform counts, the company review queue and shortcuts. */
const sum = (o?: Record<string, number>) => Object.values(o ?? {}).reduce((a, b) => a + b, 0);

export function AdminOverviewScreen() {
  const { me } = useSession();
  const metrics = useMetrics();
  const review = useAdminCompanies({ status: 'IN_REVIEW', limit: 10 });
  const m = metrics.data?.data;
  const stages = m?.applications.byStage ?? {};
  const totalApps = sum(stages);

  return (
    <>
      <PageHeader
        eyebrow={me?.role === 'MASTER_ADMIN' ? 'HiLabs Admin' : 'HiLabs HR'}
        title="Placement overview"
        description={m ? `Updated ${formatDateTime(m.generatedAt)}` : undefined}
        actions={
          <>
            <Button href={routes.admin.importLearners} variant="outline">
              <Upload className="size-4" /> Import learners
            </Button>
            <Button href={routes.admin.newCompany}>
              <Building2 className="size-4" /> Add company
            </Button>
          </>
        }
      />

      {metrics.isLoading ? (
        <PageLoader />
      ) : m ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Students" value={m.students.total} hint={`${m.students.discoverable} discoverable`} accent />
            <Stat label="Learners not yet signed up" value={m.allowlist.AVAILABLE ?? 0} hint={`${m.allowlist.CLAIMED ?? 0} claimed`} />
            <Stat label="Active companies" value={m.companies.ACTIVE ?? 0} hint={`${m.companies.IN_REVIEW ?? 0} in review`} />
            <Stat label="Live jobs" value={m.jobs.PUBLISHED ?? 0} hint={`${m.applications.last30Days} applications in 30 days`} />
          </div>

          <Card className="mt-6">
            <CardHeader title="Applications by stage" description={`${totalApps} in total`} />
            <div className="space-y-3 p-5">
              {totalApps === 0 && <p className="text-sm text-muted">No applications yet.</p>}
              {['APPLIED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'OFFERED', 'HIRED', 'REJECTED', 'WITHDRAWN']
                .filter((s) => stages[s])
                .map((s) => (
                  <div key={s} className="flex items-center gap-3 text-sm">
                    <span className="w-28 shrink-0 text-muted">{label(s)}</span>
                    <span className="h-5 flex-1 bg-paper">
                      <span className={`block h-full ${s === 'HIRED' ? 'bg-navy' : s === 'REJECTED' || s === 'WITHDRAWN' ? 'bg-ink/25' : 'bg-brand'}`} style={{ width: `${(stages[s]! / totalApps) * 100}%` }} />
                    </span>
                    <span className="w-10 text-right font-semibold tabular-nums">{stages[s]}</span>
                  </div>
                ))}
            </div>
          </Card>
        </>
      ) : null}

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <CardHeader
            title="Companies waiting for review"
            actions={
              <Link href={routes.admin.companiesWithStatus('IN_REVIEW')} className="text-sm font-medium text-brand hover:underline">
                See all
              </Link>
            }
          />
          {review.isLoading ? (
            <PageLoader />
          ) : !review.data?.data.length ? (
            <EmptyState icon={<Building2 className="size-5" />} title="Nothing to review">
              Companies that register through an invitation link land here.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {review.data.data.map((c) => (
                <li key={c.companyId}>
                  <Link href={routes.admin.company(c.companyId)} className="flex items-center gap-3 px-5 py-3.5 hover:bg-paper/70">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{c.name}</div>
                      <div className="text-xs text-muted">
                        {c.website ?? '—'} · registered {timeAgo(c.createdAt)}
                      </div>
                    </div>
                    <CompanyStatusBadge status={c.status} />
                    <ChevronRight className="size-4 text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <div className="space-y-3">
          {[
            { href: routes.admin.invitations, icon: Mail, t: 'Invite a company', d: 'Send a private registration link' },
            { href: routes.admin.students, icon: GraduationCap, t: 'Learner allowlist', d: 'Who may sign up as a student' },
            { href: routes.admin.catalog, icon: Building2, t: 'Programs & skills', d: 'The catalog everyone picks from' },
          ].map((x) => (
            <Link key={x.href} href={x.href} className="group block">
              <Card className="flex items-center gap-3 p-4 group-hover:border-ink/25">
                <span className="grid size-9 place-items-center rounded-sm bg-navy text-white">
                  <x.icon className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{x.t}</span>
                  <span className="block text-xs text-muted">{x.d}</span>
                </span>
                <ChevronRight className="size-4 text-muted" />
              </Card>
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}

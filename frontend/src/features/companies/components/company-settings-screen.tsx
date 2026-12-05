'use client';

import { PageHeader } from '@/components/layout/page-header';
import { Card } from '@/components/ui/card';
import { KeyValue } from '@/components/ui/key-value';
import { PageLoader } from '@/components/ui/spinner';
import { label } from '@/lib/utils/format';
import { useCompany } from '../hooks/use-company';
import { CompanyProfileForm } from './company-profile-form';
import { CompanyStatusBadge } from './company-status';
import { DomainList } from './domain-list';

/** /company/[companyId]/settings: the company profile, its email domains and what HiLabs set. */
export function CompanySettingsScreen() {
  const { companyId, company, isAdmin } = useCompany();
  if (!company.data) return <PageLoader />;
  const c = company.data.data;
  return (
    <>
      <PageHeader
        eyebrow={
          <span className="inline-flex items-center gap-2">
            Company profile <CompanyStatusBadge status={c.status} />
          </span>
        }
        title={c.name}
        description={isAdmin ? 'Students see this on every job you post.' : 'Only company admins can edit the company profile.'}
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <CompanyProfileForm key={company.data.etag ?? c.updatedAt} company={c} etag={company.data.etag} companyId={companyId} readOnly={!isAdmin} />
        <aside className="space-y-6">
          <DomainList companyId={companyId} isAdmin={isAdmin} />
          <Card className="p-5">
            <div className="mb-3 text-xs font-semibold tracking-wide text-muted uppercase">Set by HiLabs</div>
            <KeyValue
              items={[
                ['Contact details visible from', label(c.contactRevealStage)],
                ['Onboarding', c.onboardingRoute === 'INVITE_LINK' ? 'Invitation link' : 'Created by HiLabs'],
                [
                  'Talent scope',
                  [...c.talentScope.batchYears, ...c.talentScope.cohorts, ...c.talentScope.learnerTypes.map(label)].join(', ') ||
                    (c.talentScope.programIds.length ? `${c.talentScope.programIds.length} programs` : 'All learners'),
                ],
              ]}
            />
          </Card>
        </aside>
      </div>
    </>
  );
}


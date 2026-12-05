'use client';

import { MailPlus } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { routes } from '@/config/routes';
import { useCompany } from '../hooks/use-company';
import { CompanyStatusBanner } from './company-status';
import { HrInvitationList } from './hr-invitation-list';
import { MemberList } from './member-list';
import { MembershipRequestList } from './membership-request-list';

/** /company/[companyId]/team ("Recruiters"): members, and for admins also requests and invitations. */
export function TeamScreen() {
  const { companyId, isAdmin, company } = useCompany();
  return (
    <>
      <PageHeader
        eyebrow={`${company.data?.data.name ?? 'Company'} / Recruiters`}
        title="Recruiters"
        description={isAdmin ? 'Invite recruiters, approve requests and manage roles.' : 'Recruiters working for your company.'}
        actions={
          isAdmin && (
            <Button href={routes.company.inviteRecruiter(companyId)} disabled={company.data?.data.status !== 'ACTIVE'}>
              <MailPlus className="size-4" /> Invite recruiter
            </Button>
          )
        }
      />
      {company.data && <CompanyStatusBanner status={company.data.data.status} />}
      <div className="space-y-6">
        {isAdmin && <MembershipRequestList companyId={companyId} />}
        <MemberList companyId={companyId} isAdmin={isAdmin} />
        {isAdmin && <HrInvitationList companyId={companyId} />}
      </div>
    </>
  );
}


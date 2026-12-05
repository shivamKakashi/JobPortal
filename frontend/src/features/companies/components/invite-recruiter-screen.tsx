'use client';

import { useState } from 'react';
import { Check } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { RadioGroup } from '@/components/ui/choice';
import { Field, Input, Select } from '@/components/ui/input';
import { routes } from '@/config/routes';
import { useCompany } from '../hooks/use-company';
import { useInviteHr } from '../queries';
import type { MembershipRole } from '../types';

const CAN_DO = ['Create, publish and close jobs', 'Review applicants and move their stages', 'Search talent and invite learners to apply', 'Keep private notes on candidates'];

/** /company/[companyId]/team/invite (Figma "Invite recruiter"). Company admins only. */
export function InviteRecruiterScreen() {
  const { companyId, isAdmin, company } = useCompany();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<MembershipRole>('COMPANY_HR');
  const [access, setAccess] = useState<'approval' | 'pre'>('approval');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const invite = useInviteHr(companyId);
  const c = company.data?.data;
  const back = { href: routes.company.team(companyId), label: 'Recruiters' };

  if (!isAdmin) {
    return (
      <>
        <PageHeader back={back} title="Invite recruiter" />
        <Alert tone="warning">Only company admins can invite recruiters.</Alert>
      </>
    );
  }

  return (
    <>
      <PageHeader back={back} eyebrow={`${c?.name ?? 'Company'} / Recruiters`} title="Invite recruiter" description="They get an email with a private link to join your company." />
      {sentTo && (
        <Alert tone="success" className="mb-6" title="Invitation sent">
          {sentTo} can join once they accept. You can resend or revoke it under Recruiters.
        </Alert>
      )}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="min-w-0">
          <form
            className="space-y-5 p-5 sm:p-6"
            onSubmit={(e) => {
              e.preventDefault();
              invite.mutate(
                { email: email.trim(), membershipRole: role, preApproved: access === 'pre' },
                {
                  onSuccess: () => {
                    setSentTo(email.trim());
                    setEmail('');
                  },
                },
              );
            }}
          >
            <ErrorAlert error={invite.error} />
            {c?.status !== 'ACTIVE' && <Alert tone="warning">Your company must be active before you can invite recruiters.</Alert>}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Email" required hint={c?.restrictHrInvitesToDomains ? 'Must use one of your company’s email domains.' : undefined}>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
              </Field>
              <Field label="Membership role">
                <Select value={role} onChange={(e) => setRole(e.target.value as MembershipRole)}>
                  <option value="COMPANY_HR">Company HR</option>
                  <option value="COMPANY_ADMIN">Company admin</option>
                </Select>
              </Field>
            </div>
            <div>
              <div className="mb-2 text-[13px] font-semibold text-ink">Access after invitation acceptance</div>
              <RadioGroup
                name="access"
                value={access}
                onChange={setAccess}
                options={[
                  { value: 'approval', label: 'Needs approval · Default', description: 'After they accept, you approve them before they can see jobs and applicants.' },
                  { value: 'pre', label: 'Pre-approved', description: 'They can start as soon as they accept the invitation.' },
                ]}
              />
            </div>
            <Alert tone="info">Invitations expire in 7 days unless HiLabs has set a different limit. You can resend an expired invitation.</Alert>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" loading={invite.isPending} disabled={c?.status !== 'ACTIVE'}>
                Send invitation
              </Button>
              <Button variant="ghost" href={back.href}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
        <Card className="h-fit">
          <CardHeader title="What Company HR can do" />
          <ul className="space-y-2.5 px-5 pb-5 text-sm">
            {CAN_DO.map((t) => (
              <li key={t} className="flex gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-success" /> {t}
              </li>
            ))}
            <li className="pt-1 text-muted">Company admins can also manage recruiters and the company profile.</li>
          </ul>
        </Card>
      </div>
    </>
  );
}

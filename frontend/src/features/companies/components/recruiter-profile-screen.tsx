'use client';

import { useState } from 'react';
import { KeyRound, LogOut } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { KeyValue } from '@/components/ui/key-value';
import { routes } from '@/config/routes';
import { RecruiterProfileCard } from '@/features/account/components/recruiter-profile-form';
import { useSession } from '@/features/auth/components/auth-provider';
import { label } from '@/lib/utils/format';
import { useCompany } from '../hooks/use-company';

/** /company/[companyId]/profile (Figma "Recruiter profile"): own details, membership and security. */
export function RecruiterProfileScreen() {
  const { me, logout } = useSession();
  const { companyId } = useCompany();
  const [signingOut, setSigningOut] = useState(false);
  const membership = me?.memberships?.find((m) => m.companyId === companyId);
  return (
    <>
      <PageHeader eyebrow={`${membership?.companyName ?? 'Company'} / Recruiter profile`} title="My recruiter profile" description="How colleagues and HiLabs see you." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <RecruiterProfileCard />
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Company membership" />
            <div className="px-5 pb-5">
              <KeyValue
                items={[
                  ['Company', membership?.companyName ?? '—'],
                  ['Role', membership ? `${label(membership.role)} · ${label(membership.status)}` : '—'],
                ]}
              />
              <p className="mt-3 text-sm text-muted">Your company admin manages roles and access. HiLabs can help if your access is wrong.</p>
            </div>
          </Card>
          <Card>
            <CardHeader title="Security" />
            <div className="flex flex-col gap-2 px-5 pb-5">
              <Button variant="outline" href={routes.settings}>
                <KeyRound className="size-4" /> Change password
              </Button>
              <Button
                variant="ghost"
                loading={signingOut}
                onClick={() => {
                  setSigningOut(true);
                  void logout(true);
                }}
              >
                <LogOut className="size-4" /> Sign out of all devices
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

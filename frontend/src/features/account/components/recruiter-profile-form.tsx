'use client';

import { useState, type ChangeEvent } from 'react';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { PageLoader } from '@/components/ui/spinner';
import { useToast } from '@/components/ui/toast';
import { useSession } from '@/features/auth/components/auth-provider';
import { useMyRecruiterProfile, useUpdateMyRecruiterProfile } from '@/features/companies/queries';
import type { CompanyUserProfile } from '@/features/companies/types';

/** The recruiter's own details (Figma "Recruiter details"). Used on /company/[id]/profile. */
export function RecruiterProfileCard() {
  const q = useMyRecruiterProfile();
  if (!q.data) return <Card className="p-5"><PageLoader /></Card>;
  return <RecruiterProfileForm key={q.data.etag ?? ''} profile={q.data.data} etag={q.data.etag} />;
}

function RecruiterProfileForm({ profile, etag }: { profile: CompanyUserProfile; etag: string | null }) {
  const [f, setF] = useState({ name: profile.name, designation: profile.designation ?? '', phone: profile.phone ?? '', linkedinUrl: profile.linkedinUrl ?? '' });
  const update = useUpdateMyRecruiterProfile();
  const toast = useToast();
  const { me, reloadMe } = useSession();
  const set = (k: keyof typeof f) => (e: ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }));
  const orNull = (v: string) => v.trim() || null;

  return (
    <Card>
      <CardHeader title="Recruiter details" description="Shown to your colleagues and to HiLabs." />
      <form
        className="grid gap-4 p-5 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          update.mutate(
            {
              body: { name: f.name.trim(), designation: orNull(f.designation), phone: orNull(f.phone), linkedinUrl: orNull(f.linkedinUrl) },
              etag,
            },
            {
              // The name in the top bar comes from /auth/me.
              onSuccess: async () => {
                await reloadMe();
                toast('Profile saved');
              },
            },
          );
        }}
      >
        <ErrorAlert error={update.error} className="sm:col-span-2" />
        <Field label="Name" required>
          <Input value={f.name} onChange={set('name')} required maxLength={100} />
        </Field>
        <Field label="Email" hint={me?.emailDomainStatus === 'COMPANY_DOMAIN' ? 'Verified · company domain · locked' : 'Verified · locked'}>
          <Input value={me?.email ?? ''} disabled readOnly />
        </Field>
        <Field label="Designation">
          <Input value={f.designation} onChange={set('designation')} maxLength={100} />
        </Field>
        <Field label="Phone" hint="Optional">
          <Input type="tel" value={f.phone} onChange={set('phone')} />
        </Field>
        <Field label="LinkedIn">
          <Input type="url" value={f.linkedinUrl} onChange={set('linkedinUrl')} placeholder="https://" />
        </Field>
        <div className="flex justify-end sm:col-span-2">
          <Button type="submit" loading={update.isPending}>
            Save recruiter profile
          </Button>
        </div>
      </form>
      {!profile.phone && (
        <Alert tone="info" className="mx-5 mb-5">
          Adding a phone number helps HiLabs reach you about drives.
        </Alert>
      )}
    </Card>
  );
}

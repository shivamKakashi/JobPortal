'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { KeyValue } from '@/components/ui/key-value';
import { homeFor } from '../home-route';
import { useActivate, useActivationLink } from '../queries';
import type { Role } from '../types';
import { AuthHeading } from './auth-frame';
import { PasswordField } from './password-field';
import { TokenLinkState, useLinkToken } from './token-link-state';

const ROLE: Record<Role, string> = {
  MASTER_ADMIN: 'HiLabs Admin',
  PORTAL_HR: 'HiLabs HR',
  COMPANY_USER: 'Company Admin',
  STUDENT: 'Student',
};

/** /activate?token=…: HiLabs staff and HiLabs-created company admins set their first password. */
export function ActivationScreen() {
  const token = useLinkToken();
  const link = useActivationLink(token);
  const activate = useActivate(token);
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [mismatch, setMismatch] = useState(false);

  if (!link.data) return <TokenLinkState token={token} isLoading={link.isLoading} error={link.error} />;
  const a = link.data;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMismatch(password !== confirm);
    if (password !== confirm) return;
    try {
      const me = await activate.mutateAsync(password);
      router.replace(homeFor(me));
    } catch {
      /* shown by ErrorAlert */
    }
  }

  return (
    <>
      <AuthHeading title={`Welcome, ${a.name.split(' ')[0]}`}>Set a password to activate your HiLabs Careers account.</AuthHeading>
      <div className="mb-6 rounded-lg border border-line bg-paper/60 p-4">
        <KeyValue
          items={[
            ['Email', a.email],
            ['Role', ROLE[a.role]],
            ...(a.companyName ? ([['Company', a.companyName]] as [string, string][]) : []),
          ]}
        />
      </div>
      <form onSubmit={submit} className="space-y-4">
        <ErrorAlert error={mismatch ? new Error('The two passwords do not match.') : activate.error} />
        <PasswordField label="Create a password" value={password} onChange={setPassword} autoComplete="new-password" showRules />
        <PasswordField label="Confirm password" value={confirm} onChange={setConfirm} autoComplete="new-password" />
        <Button type="submit" size="lg" className="w-full" loading={activate.isPending || activate.isSuccess}>
          Activate account
        </Button>
      </form>
    </>
  );
}

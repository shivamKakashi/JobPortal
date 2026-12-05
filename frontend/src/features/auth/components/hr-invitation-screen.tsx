'use client';

import { useState } from 'react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { KeyValue } from '@/components/ui/key-value';
import { routes } from '@/config/routes';
import { formatDate, label } from '@/lib/utils/format';
import { useAcceptHrInvitation, useHrInvitationLink } from '../queries';
import type { AcceptHrInvitationRequest } from '../types';
import { AuthHeading, SuccessPanel } from './auth-frame';
import { PasswordField } from './password-field';
import { TokenLinkState, useLinkToken } from './token-link-state';

/** /hr/invite?token=… (PRD §3.3): the invited recruiter joins with a locked email. */
export function HrInvitationScreen() {
  const token = useLinkToken();
  const link = useHrInvitationLink(token);
  const accept = useAcceptHrInvitation(token);
  const [form, setForm] = useState({ name: '', designation: '', phone: '' });
  const [password, setPassword] = useState('');

  if (!link.data) return <TokenLinkState token={token} isLoading={link.isLoading} error={link.error} />;
  const inv = link.data;

  if (accept.data) {
    const result = accept.data;
    return (
      <SuccessPanel
        title={result.status === 'ACTIVE' ? `You have joined ${inv.companyName}` : 'Request sent'}
        action={<Button href={routes.auth.signIn} variant="dark">Sign in</Button>}
      >
        {result.status === 'ACTIVE'
          ? 'Your access is active. Sign in to start recruiting.'
          : `A ${inv.companyName} admin needs to approve your access. We will email you as soon as they do; you can sign in meanwhile.`}
      </SuccessPanel>
    );
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const body: AcceptHrInvitationRequest = { password };
    if (!inv.existingAccount) body.name = form.name.trim();
    if (form.designation.trim()) body.designation = form.designation.trim();
    if (form.phone.trim()) body.phone = form.phone.trim();
    accept.mutate(body);
  }

  return (
    <>
      <AuthHeading title={`Join ${inv.companyName}`}>You were invited to recruit HiLabs learners on HiLabs Careers.</AuthHeading>
      <div className="mb-6 rounded-lg border border-line bg-paper/60 p-4">
        <KeyValue
          items={[
            ['Email (locked)', inv.email],
            ['Role', label(inv.membershipRole)],
            ['Invitation valid until', formatDate(inv.expiresAt)],
          ]}
        />
      </div>
      <form onSubmit={submit} className="space-y-4">
        <ErrorAlert error={accept.error} />
        {!inv.existingAccount && (
          <Field label="Full name" required>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required maxLength={100} autoComplete="name" />
          </Field>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Designation">
            <Input value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} placeholder="Talent Partner" />
          </Field>
          <Field label="Phone">
            <Input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91…" />
          </Field>
        </div>
        {inv.existingAccount ? (
          <PasswordField label="Your existing password" value={password} onChange={setPassword} hint="You already have an account with this email." />
        ) : (
          <PasswordField label="Create a password" value={password} onChange={setPassword} autoComplete="new-password" showRules />
        )}
        <Button type="submit" size="lg" className="w-full" loading={accept.isPending}>
          Accept invitation
        </Button>
      </form>
    </>
  );
}

'use client';

import { useState } from 'react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { TagInput } from '@/components/ui/tag-input';
import { routes } from '@/config/routes';
import { formatDate } from '@/lib/utils/format';
import { useCompanyRegistrationLink, useRegisterCompany } from '../queries';
import type { CompanyRegistrationLink } from '../types';
import { AuthHeading, SuccessPanel } from './auth-frame';
import { PasswordField } from './password-field';
import { TokenLinkState, useLinkToken } from './token-link-state';

/** /company/register?token=… (route A, PRD §3.2): the invited company admin registers the company and their own account. */
export function CompanyRegistrationScreen() {
  const token = useLinkToken();
  const link = useCompanyRegistrationLink(token);
  if (!link.data) return <TokenLinkState token={token} isLoading={link.isLoading} error={link.error} />;
  return <RegisterForm invitation={link.data} token={token} />;
}

const FREE_MAIL = /^(gmail|googlemail|yahoo|outlook|hotmail|live|icloud|proton|protonmail|rediffmail|aol)\./;

function RegisterForm({ invitation, token }: { invitation: CompanyRegistrationLink; token: string }) {
  const contactDomain = invitation.contactEmail.split('@')[1] ?? '';
  const register = useRegisterCompany();
  const [form, setForm] = useState({
    name: invitation.proposedCompanyName,
    website: '',
    location: '',
    linkedinUrl: '',
    gstin: '',
    adminName: '',
    adminEmail: invitation.contactEmail,
  });
  const [domains, setDomains] = useState<string[]>(contactDomain && !FREE_MAIL.test(contactDomain) ? [contactDomain] : []);
  const [password, setPassword] = useState('');
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  if (register.data) {
    const done = register.data;
    return (
      <SuccessPanel title="Company registered" action={<Button href={routes.auth.signIn} variant="dark">Go to sign in</Button>}>
        {done.adminEmailVerificationRequired
          ? `We sent a verification link to ${form.adminEmail}. Click it to confirm your email; then HiLabs will review your company.`
          : done.status === 'ACTIVE'
            ? 'Your company is active. Sign in to post your first job.'
            : 'HiLabs will review your company shortly. We will email you when it is approved, usually within one working day.'}
      </SuccessPanel>
    );
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    register.mutate({
      invitationToken: token,
      name: form.name.trim(),
      website: form.website.trim(),
      location: form.location.trim(),
      linkedinUrl: form.linkedinUrl.trim() || null,
      gstin: form.gstin.trim() || null,
      emailDomains: domains,
      adminName: form.adminName.trim(),
      adminEmail: form.adminEmail.trim(),
      adminPassword: password,
    });
  }

  return (
    <>
      <AuthHeading title="Register your company">
        HiLabs invited <strong className="text-ink">{invitation.proposedCompanyName}</strong> to hire HiLabs learners. This link is valid until{' '}
        {formatDate(invitation.expiresAt)}.
      </AuthHeading>
      <form onSubmit={submit} className="space-y-5">
        <ErrorAlert error={register.error} />
        <fieldset className="space-y-4">
          <legend className="mb-3 text-xs font-semibold tracking-wider text-brand uppercase">Company</legend>
          <Field label="Company name" required>
            <Input value={form.name} onChange={set('name')} required maxLength={200} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Website" required>
              <Input type="url" placeholder="https://" value={form.website} onChange={set('website')} required />
            </Field>
            <Field label="Location" required>
              <Input value={form.location} onChange={set('location')} required placeholder="Bengaluru, India" />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="LinkedIn page">
              <Input type="url" placeholder="https://linkedin.com/company/…" value={form.linkedinUrl} onChange={set('linkedinUrl')} />
            </Field>
            <Field label="GSTIN" hint="15 letters and digits">
              <Input value={form.gstin} onChange={set('gstin')} maxLength={15} className="uppercase" />
            </Field>
          </div>
          <Field label="Company email domains" hint="For example northstar.com. Free-mail domains such as gmail.com are not allowed.">
            <TagInput value={domains} onChange={setDomains} placeholder="Type a domain and press Enter" max={10} />
          </Field>
        </fieldset>
        <fieldset className="space-y-4">
          <legend className="mb-3 text-xs font-semibold tracking-wider text-brand uppercase">Your admin account</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Your name" required>
              <Input value={form.adminName} onChange={set('adminName')} required maxLength={100} autoComplete="name" />
            </Field>
            <Field label="Your work email" required hint={form.adminEmail !== invitation.contactEmail ? 'A different email needs verifying first.' : undefined}>
              <Input type="email" value={form.adminEmail} onChange={set('adminEmail')} required autoComplete="email" />
            </Field>
          </div>
          <PasswordField label="Password" value={password} onChange={setPassword} autoComplete="new-password" showRules />
        </fieldset>
        <Button type="submit" size="lg" className="w-full" loading={register.isPending}>
          Register company
        </Button>
      </form>
    </>
  );
}

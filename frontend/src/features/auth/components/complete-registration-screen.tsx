'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { routes } from '@/config/routes';
import { useCompleteRegistration, useRegistrationLink } from '../queries';
import type { RegistrationLink } from '../types';
import { AuthHeading } from './auth-frame';
import { PasswordField } from './password-field';
import { TokenLinkState, useLinkToken } from './token-link-state';

/** /register/complete?token=…: the learner sets a name and password, then lands on their profile. */
export function CompleteRegistrationScreen() {
  const token = useLinkToken();
  const link = useRegistrationLink(token);
  if (!link.data) return <TokenLinkState token={token} isLoading={link.isLoading} error={link.error} />;
  return <CompleteForm registration={link.data} token={token} />;
}

function CompleteForm({ registration, token }: { registration: RegistrationLink; token: string }) {
  const router = useRouter();
  const complete = useCompleteRegistration();
  const [firstName, setFirstName] = useState(registration.firstName ?? '');
  const [lastName, setLastName] = useState(registration.lastName ?? '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [mismatch, setMismatch] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMismatch(password !== confirm);
    if (password !== confirm) return;
    try {
      await complete.mutateAsync({ token, password, firstName: firstName.trim(), lastName: lastName.trim() });
      router.replace(`${routes.student.profile}?welcome=1`);
    } catch {
      /* shown by ErrorAlert */
    }
  }

  return (
    <>
      <AuthHeading title="Set up your account">
        You are joining as <strong className="text-ink">{registration.email}</strong>.
      </AuthHeading>
      <form onSubmit={submit} className="space-y-4">
        <ErrorAlert error={mismatch ? new Error('The two passwords do not match.') : complete.error} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name" required>
            <Input value={firstName} onChange={(e) => setFirstName(e.target.value)} required maxLength={100} autoComplete="given-name" />
          </Field>
          <Field label="Last name" required>
            <Input value={lastName} onChange={(e) => setLastName(e.target.value)} required maxLength={100} autoComplete="family-name" />
          </Field>
        </div>
        <PasswordField label="Create a password" value={password} onChange={setPassword} autoComplete="new-password" showRules />
        <PasswordField label="Confirm password" value={confirm} onChange={setConfirm} autoComplete="new-password" />
        <Button type="submit" size="lg" className="w-full" loading={complete.isPending || complete.isSuccess}>
          Create my account
        </Button>
      </form>
    </>
  );
}

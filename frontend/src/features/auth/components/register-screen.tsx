'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { routes } from '@/config/routes';
import { useStartRegistration } from '../queries';
import { AuthFooterLink, AuthHeading, SuccessPanel } from './auth-frame';

/** /register: a learner on the HiLabs allowlist asks for a sign-up link. */
export function RegisterScreen() {
  const [email, setEmail] = useState('');
  const start = useStartRegistration();

  if (start.data) {
    return (
      <SuccessPanel
        title="Check your inbox"
        action={
          <Button variant="outline" onClick={() => start.reset()}>
            Use a different email
          </Button>
        }
      >
        {start.data.message} The link is valid for 24 hours. If nothing arrives, make sure you used the email HiLabs has on file for you.
      </SuccessPanel>
    );
  }

  return (
    <>
      <AuthHeading title="Activate your student account">
        Enter the email you gave HiLabs. If you are on the learner list, we will email you a link to set your password.
      </AuthHeading>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          start.mutate(email.trim());
        }}
        className="space-y-4"
      >
        <ErrorAlert error={start.error} />
        <Field label="Email" required hint="Use the same address HiLabs enrolled you with.">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required autoFocus />
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={start.isPending}>
          Email me a link
        </Button>
      </form>
      <AuthFooterLink>
        Already have an account?{' '}
        <Link href={routes.auth.signIn} className="font-medium text-brand hover:underline">
          Sign in
        </Link>
      </AuthFooterLink>
    </>
  );
}

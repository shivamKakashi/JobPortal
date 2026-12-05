'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { routes } from '@/config/routes';
import { useRequestPasswordReset } from '../queries';
import { AuthFooterLink, AuthHeading, SuccessPanel } from './auth-frame';

/** /forgot-password */
export function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const request = useRequestPasswordReset();

  if (request.isSuccess) {
    return (
      <SuccessPanel title="Check your inbox" action={<Button href={routes.auth.signIn} variant="dark">Back to sign in</Button>}>
        If an account exists for <strong className="text-ink">{email}</strong>, we have sent a reset link. It works once and expires in 15 minutes.
      </SuccessPanel>
    );
  }

  return (
    <>
      <AuthHeading title="Reset your password">Enter your account email and we will send you a reset link.</AuthHeading>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          request.mutate(email.trim());
        }}
        className="space-y-4"
      >
        <ErrorAlert error={request.error} />
        <Field label="Email" required>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required autoFocus />
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={request.isPending}>
          Send reset link
        </Button>
      </form>
      <AuthFooterLink>
        Remembered it?{' '}
        <Link href={routes.auth.signIn} className="font-medium text-brand hover:underline">
          Sign in
        </Link>
      </AuthFooterLink>
    </>
  );
}

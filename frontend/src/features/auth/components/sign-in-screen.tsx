'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { routes } from '@/config/routes';
import { homeFor, safeNext } from '../home-route';
import { useSignIn } from '../queries';
import type { Me } from '../types';
import { useSession } from './auth-provider';
import { AuthFooterLink, AuthHeading } from './auth-frame';
import { PasswordField } from './password-field';

/** /login. Sends the person on to `?next=` or to their workspace. */
export function SignInScreen() {
  const { status, me } = useSession();
  const signIn = useSignIn();
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const target = (m: Me) => next ?? homeFor(m);

  useEffect(() => {
    if (status === 'signed-in' && me) router.replace(target(me));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, me]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const m = await signIn.mutateAsync({ email: email.trim(), password });
      router.replace(target(m));
    } catch {
      /* shown by ErrorAlert */
    }
  }

  return (
    <>
      <AuthHeading title="Sign in">Welcome back to HiLabs Careers.</AuthHeading>
      <form onSubmit={submit} className="space-y-4">
        <ErrorAlert error={signIn.error} />
        <Field label="Email" required>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required autoFocus />
        </Field>
        <PasswordField value={password} onChange={setPassword} />
        <div className="flex justify-end">
          <Link href={routes.auth.forgotPassword} className="text-sm font-medium text-brand hover:underline">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" size="lg" className="w-full" loading={signIn.isPending || signIn.isSuccess}>
          Sign in
        </Button>
      </form>
      <AuthFooterLink>
        HiLabs learner without an account?{' '}
        <Link href={routes.auth.register} className="font-medium text-brand hover:underline">
          Activate your account
        </Link>
      </AuthFooterLink>
      <p className="mt-3 text-center text-xs text-muted">Companies join by invitation from HiLabs.</p>
    </>
  );
}

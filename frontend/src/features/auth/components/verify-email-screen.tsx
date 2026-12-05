'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { PageLoader } from '@/components/ui/spinner';
import { useToast } from '@/components/ui/toast';
import { routes } from '@/config/routes';
import { isApiError } from '@/lib/api/errors';
import { useConfirmEmail, useResendVerification } from '../queries';
import { AuthHeading, SuccessPanel } from './auth-frame';
import { TokenLinkState, useLinkToken } from './token-link-state';

/** /verify-email?token=…: confirms the address as soon as the page opens. */
export function VerifyEmailScreen() {
  const token = useLinkToken();
  const confirm = useConfirmEmail();
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    confirm.mutate(token);
  }, [token, confirm]);

  if (!token) return <TokenLinkState token="" isLoading={false} error={null} />;
  if (confirm.error) return <ExpiredVerification error={confirm.error} />;
  if (!confirm.data) return <PageLoader label="Verifying your email…" />;

  const status = confirm.data.companyStatus;
  return (
    <SuccessPanel title="Email verified" action={<Button href={routes.auth.signIn} variant="dark">Sign in</Button>}>
      {status === 'IN_REVIEW'
        ? 'Thanks. Your company is now with HiLabs for a quick background check. We will email you as soon as it is approved.'
        : status === 'ACTIVE'
          ? 'Your company is active. Sign in to post jobs and invite your recruiters.'
          : 'Your email address is confirmed.'}
    </SuccessPanel>
  );
}

function ExpiredVerification({ error }: { error: unknown }) {
  const [email, setEmail] = useState('');
  const resend = useResendVerification();
  const toast = useToast();
  const expired = isApiError(error, 'LINK_EXPIRED');
  return (
    <>
      <AuthHeading title={expired ? 'This link has expired' : 'We could not verify your email'}>
        Enter your email and we will send a fresh verification link.
      </AuthHeading>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          resend.mutate(email.trim(), {
            onSuccess: () => toast('If that account needs verifying, a new link is on its way.'),
            onError: (err) => toast(err instanceof Error ? err.message : 'Could not send', 'error'),
          });
        }}
      >
        <Field label="Email" required>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Button type="submit" className="w-full" size="lg" loading={resend.isPending}>
          Send a new link
        </Button>
      </form>
    </>
  );
}

'use client';

import { useState } from 'react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { routes } from '@/config/routes';
import { useConfirmPasswordReset } from '../queries';
import { AuthHeading, SuccessPanel } from './auth-frame';
import { PasswordField } from './password-field';
import { TokenLinkState, useLinkToken } from './token-link-state';

/** /reset-password?token=…. There is no describe endpoint for reset tokens; the confirm call validates it. */
export function ResetPasswordScreen() {
  const token = useLinkToken();
  const reset = useConfirmPasswordReset();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [mismatch, setMismatch] = useState(false);

  if (!token) return <TokenLinkState token="" isLoading={false} error={null} />;

  if (reset.isSuccess) {
    return (
      <SuccessPanel title="Password changed" action={<Button href={routes.auth.signIn} variant="dark">Sign in</Button>}>
        Your password was reset and every other session was signed out. Sign in with your new password.
      </SuccessPanel>
    );
  }

  return (
    <>
      <AuthHeading title="Choose a new password">The reset link works once and expires 15 minutes after it was sent.</AuthHeading>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setMismatch(password !== confirm);
          if (password === confirm) reset.mutate({ token, password });
        }}
        className="space-y-4"
      >
        <ErrorAlert error={mismatch ? new Error('The two passwords do not match.') : reset.error} />
        <PasswordField label="New password" value={password} onChange={setPassword} autoComplete="new-password" showRules />
        <PasswordField label="Confirm new password" value={confirm} onChange={setConfirm} autoComplete="new-password" />
        <Button type="submit" size="lg" className="w-full" loading={reset.isPending}>
          Reset password
        </Button>
      </form>
    </>
  );
}

'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PageLoader } from '@/components/ui/spinner';
import { routes } from '@/config/routes';
import { isApiError } from '@/lib/api/errors';

/** The `?token=` of an emailed link. */
export function useLinkToken(): string {
  return useSearchParams().get('token') ?? '';
}

/** What to show while an emailed link is checked: missing token, loading, or expired / broken. */
export function TokenLinkState({ token, isLoading, error }: { token: string; isLoading: boolean; error: unknown }) {
  if (!token) {
    return <BrokenLink title="This link is incomplete">Open the link from your email again, or copy the whole address into the browser.</BrokenLink>;
  }
  if (isLoading) return <PageLoader label="Checking your link…" />;
  if (error) {
    const expired = isApiError(error) && (error.code === 'LINK_EXPIRED' || error.status === 404 || error.status === 410);
    return (
      <BrokenLink title={expired ? 'This link has expired' : 'We could not open this link'}>
        {expired
          ? 'Links work once and expire after a while. Ask for a new one, or sign in if you already finished.'
          : error instanceof Error
            ? error.message
            : 'Please try again.'}
      </BrokenLink>
    );
  }
  return null;
}

function BrokenLink({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-5">
      <Alert tone="warning" title={title}>
        {children}
      </Alert>
      <div className="flex gap-2">
        <Button href={routes.auth.signIn} variant="dark">
          Go to sign in
        </Button>
        <Button href={routes.home} variant="outline">
          Home
        </Button>
      </div>
      <p className="text-xs text-muted">
        Students can request a fresh signup link from{' '}
        <Link href={routes.auth.register} className="text-brand hover:underline">
          the activation page
        </Link>
        .
      </p>
    </div>
  );
}

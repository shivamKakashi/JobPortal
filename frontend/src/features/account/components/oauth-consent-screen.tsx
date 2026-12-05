'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { BadgeCheck, Eye, PencilLine, TriangleAlert } from 'lucide-react';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/choice';
import { PageLoader } from '@/components/ui/spinner';
import { routes } from '@/config/routes';
import { AuthHeading } from '@/features/auth/components/auth-frame';
import { useSession } from '@/features/auth/components/auth-provider';
import { roleLabel } from '@/features/auth/home-route';
import { useDecideOAuthRequest, useOAuthRequest } from '../queries';

/**
 * Consent screen for AI apps (Claude, ChatGPT…) connecting over MCP. The API's /oauth/authorize
 * sends the browser here with ?request=…, or with ?error=… when the app's request was invalid.
 */
export function OAuthConsentScreen() {
  return (
    <Suspense fallback={<PageLoader />}>
      <OAuthConsent />
    </Suspense>
  );
}

function OAuthConsent() {
  const params = useSearchParams();
  const requestId = params.get('request');
  const error = params.get('error');
  const { status, me, logout } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === 'signed-out' && requestId) router.replace(routes.auth.signInThenReturn(`${routes.auth.oauthConsent}?request=${requestId}`));
  }, [status, requestId, router]);

  if (error || !requestId) {
    return (
      <>
        <AuthHeading title="Can’t connect this app">The AI app sent a request this site can’t accept.</AuthHeading>
        <Alert tone="error" title={error ?? 'invalid_request'}>
          {params.get('error_description') ?? 'The connection link is incomplete.'}
        </Alert>
        <p className="mt-6 text-sm text-muted">Go back to the AI app and try connecting again. If it keeps failing, contact HiLabs.</p>
      </>
    );
  }

  if (status !== 'signed-in' || !me) return <PageLoader />;

  return (
    <ConsentForm
      requestId={requestId}
      who={`${me.email} (${roleLabel[me.role]})`}
      onSwitchAccount={async () => {
        await logout();
      }}
    />
  );
}

function ConsentForm({ requestId, who, onSwitchAccount }: { requestId: string; who: string; onSwitchAccount: () => Promise<void> }) {
  const q = useOAuthRequest(requestId);
  const decision = useDecideOAuthRequest(requestId);
  const [allowWrites, setAllowWrites] = useState(false);
  // Stays set after success too: the page is about to leave.
  const [busy, setBusy] = useState<'approve' | 'deny' | null>(null);

  if (q.isLoading) return <PageLoader />;
  if (q.error || !q.data) {
    return (
      <>
        <AuthHeading title="Connection request expired">Requests are valid for 10 minutes and can be answered once.</AuthHeading>
        <ErrorAlert error={q.error} />
        <p className="mt-6 text-sm text-muted">Go back to the AI app and start connecting again.</p>
      </>
    );
  }

  const info = q.data.data;

  function decide(approve: boolean) {
    setBusy(approve ? 'approve' : 'deny');
    decision.mutate(
      { approve, allowWrites: approve && allowWrites },
      { onSuccess: (redirectUrl) => window.location.assign(redirectUrl), onError: () => setBusy(null) },
    );
  }

  return (
    <>
      <AuthHeading title={`Connect ${info.client.name}?`}>
        {info.client.name} wants to use your HiLabs Careers account through MCP.
      </AuthHeading>

      <div className="space-y-4">
        <ErrorAlert error={decision.error} />

        <div className="rounded-lg border border-line bg-paper/60 p-4 text-sm">
          <div className="flex items-center gap-2 font-medium">
            {info.client.verified && <BadgeCheck className="size-4 text-brand" />}
            {info.client.name}
          </div>
          <dl className="mt-2 space-y-1 text-xs text-muted">
            {info.client.identifier ? (
              <div>
                Identified by <span className="font-medium text-ink">{info.client.identifier}</span>
              </div>
            ) : (
              <div>The app chose this name itself. Check the address below is the app you expect.</div>
            )}
            <div>
              After you answer, you go back to <span className="font-medium text-ink">{info.redirectHost}</span>
            </div>
            <div>
              Signed in as <span className="font-medium text-ink">{who}</span>.{' '}
              <button type="button" className="font-medium text-brand hover:underline" onClick={() => void onSwitchAccount()}>
                Use another account
              </button>
            </div>
          </dl>
        </div>

        {info.loopbackOnly && (
          <Alert tone="warning" title="This app runs on your own computer">
            Only continue if you just started connecting it yourself. Any program on this computer could claim to be it.
          </Alert>
        )}

        <div className="space-y-3 text-sm">
          <div className="flex gap-3">
            <Eye className="mt-0.5 size-4 shrink-0 text-muted" />
            <span>It can see what you can see here: your profile, jobs, applications and notifications, depending on your role.</span>
          </div>
          {info.canRequestWrites && (
            <div className="flex gap-3">
              <PencilLine className="mt-0.5 size-4 shrink-0 text-muted" />
              <Checkbox
                checked={allowWrites}
                onChange={(e) => setAllowWrites(e.target.checked)}
                label="Also allow changes"
                description="Such as applying to a job, withdrawing, or moving an applicant. Leave this off to give read-only access."
              />
            </div>
          )}
          <div className="flex gap-3 text-xs text-muted">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            <span>
              You can disconnect it at any time under{' '}
              <Link href={routes.settings} className="font-medium text-brand hover:underline">
                Account settings
              </Link>
              .
            </span>
          </div>
        </div>

        <div className="flex gap-3 pt-2">
          <Button variant="outline" size="lg" className="flex-1" loading={busy === 'deny'} disabled={!!busy} onClick={() => decide(false)}>
            Deny
          </Button>
          <Button size="lg" className="flex-1" loading={busy === 'approve'} disabled={!!busy} onClick={() => decide(true)}>
            Allow
          </Button>
        </div>
      </div>
    </>
  );
}

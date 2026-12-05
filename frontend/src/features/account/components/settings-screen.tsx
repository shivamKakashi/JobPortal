'use client';

import { PageHeader } from '@/components/layout/page-header';
import { useSession } from '@/features/auth/components/auth-provider';
import { EmailPreferences } from '@/features/notifications/components/email-preferences';
import { ApiTokens } from './api-tokens';
import { ChangePasswordForm } from './change-password-form';
import { SessionList } from './session-list';

/** /settings: password, sessions, email preferences and MCP tokens. Recruiters edit their profile at /company/[id]/profile. */
export function SettingsScreen() {
  const { me } = useSession();
  return (
    <>
      <PageHeader eyebrow="Account" title="Account settings" description={me?.email} />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-6">
          <ChangePasswordForm />
          <SessionList />
        </div>
        <div className="min-w-0 space-y-6">
          <EmailPreferences />
          <ApiTokens />
        </div>
      </div>
    </>
  );
}


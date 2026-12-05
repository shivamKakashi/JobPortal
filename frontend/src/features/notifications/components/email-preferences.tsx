'use client';

import { ErrorAlert } from '@/components/ui/alert';
import { Card, CardHeader } from '@/components/ui/card';
import { Toggle } from '@/components/ui/choice';
import { PageLoader } from '@/components/ui/spinner';
import { useToast } from '@/components/ui/toast';
import { useNotificationPreferences, useSetEmailPreference } from '../queries';

/** Account settings card: which notification types also send an email. */
export function EmailPreferences() {
  const q = useNotificationPreferences();
  const setPreference = useSetEmailPreference();
  const toast = useToast();
  return (
    <Card>
      <CardHeader title="Email notifications" description="In-app notifications are always on. Security emails (password, new sign-ins) cannot be turned off." />
      <ErrorAlert error={setPreference.error} className="m-5" />
      {q.isLoading || !q.data ? (
        <PageLoader />
      ) : (
        <ul className="divide-y divide-line">
          {q.data.data.preferences.map((p) => (
            <li key={p.type} className="flex items-center justify-between gap-4 px-5 py-3">
              <span className="text-sm">{p.description}</span>
              <Toggle
                checked={p.emailEnabled}
                label={p.description}
                onChange={(v) =>
                  setPreference.mutate({ type: p.type, emailEnabled: v }, { onSuccess: () => toast(v ? 'Email turned on' : 'Email turned off') })
                }
              />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

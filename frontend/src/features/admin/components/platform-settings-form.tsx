'use client';

import { useState } from 'react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { PageLoader } from '@/components/ui/spinner';
import { useToast } from '@/components/ui/toast';
import { timeAgo } from '@/lib/utils/format';
import { PLATFORM_SETTINGS } from '../lib/settings';
import { usePlatformSettings, useUpdatePlatformSettings } from '../queries';
import type { PlatformSettings } from '../types';

/** The platform rules (If-Match). */
export function PlatformSettingsForm({ readOnly }: { readOnly: boolean }) {
  const q = usePlatformSettings();
  if (!q.data) return <Card className="p-5"><PageLoader /></Card>;
  return <SettingsEditor key={q.data.data.version} saved={q.data.data} etag={q.data.etag} readOnly={readOnly} />;
}

function SettingsEditor({ saved, etag, readOnly }: { saved: PlatformSettings; etag: string | null; readOnly: boolean }) {
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(PLATFORM_SETTINGS.map((s) => [s.key, String(saved[s.key])])));
  const update = useUpdatePlatformSettings();
  const toast = useToast();
  const changed = PLATFORM_SETTINGS.filter((s) => Number(values[s.key]) !== saved[s.key]);

  return (
    <Card>
      <CardHeader title="Rules" description={`Version ${saved.version} · updated ${timeAgo(saved.updatedAt)}`} />
      <form
        className="space-y-5 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          update.mutate(
            { body: Object.fromEntries(changed.map((s) => [s.key, Number(values[s.key])])), etag },
            { onSuccess: () => toast('Settings saved') },
          );
        }}
      >
        <ErrorAlert error={update.error} />
        <fieldset disabled={readOnly} className="grid gap-4 sm:grid-cols-2">
          {PLATFORM_SETTINGS.map((s) => (
            <Field key={s.key} label={s.label} hint={s.hint}>
              <Input type="number" min={s.min} max={s.max} value={values[s.key] ?? ''} onChange={(e) => setValues({ ...values, [s.key]: e.target.value })} required />
            </Field>
          ))}
        </fieldset>
        {!readOnly && (
          <div className="flex items-center justify-end gap-3 border-t border-line pt-4">
            {changed.length > 0 && <span className="text-xs text-muted">{changed.length} changed</span>}
            <Button type="submit" disabled={!changed.length} loading={update.isPending}>
              Save settings
            </Button>
          </div>
        )}
      </form>
    </Card>
  );
}

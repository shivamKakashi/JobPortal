'use client';

import { ErrorAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader } from '@/components/ui/card';
import { Toggle } from '@/components/ui/choice';
import { PageLoader } from '@/components/ui/spinner';
import { useToast } from '@/components/ui/toast';
import { formatDateTime, label } from '@/lib/utils/format';
import { useFeatureFlags, useSetFeatureFlag } from '../queries';

/** Feature switches (HiLabs Admin only). */
export function FeatureFlagList() {
  const q = useFeatureFlags();
  const setFlag = useSetFeatureFlag();
  const toast = useToast();
  return (
    <Card>
      <CardHeader title="Feature flags" description="Changes take up to 15 seconds to apply. A switched-off feature answers 404." />
      <ErrorAlert error={setFlag.error} className="m-5" />
      {!q.data ? (
        <PageLoader />
      ) : (
        <ul className="divide-y divide-line">
          {q.data.data.map((f) => (
            <li key={f.key} className="flex items-start justify-between gap-4 px-5 py-3.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-medium">
                  {label(f.key)} {f.enabled && <Badge tone="blue">On</Badge>}
                </div>
                <div className="text-xs text-muted">{f.description}</div>
                <div className="mt-0.5 text-[11px] text-muted">Changed {formatDateTime(f.updatedAt)}</div>
              </div>
              <Toggle
                checked={f.enabled}
                label={f.key}
                onChange={(enabled) => setFlag.mutate({ key: f.key, enabled }, { onSuccess: () => toast(`${label(f.key)} ${enabled ? 'on' : 'off'}`) })}
              />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

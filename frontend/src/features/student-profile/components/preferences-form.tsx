'use client';

import { useState } from 'react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/choice';
import { Field, Input } from '@/components/ui/input';
import { PageLoader } from '@/components/ui/spinner';
import { TagInput } from '@/components/ui/tag-input';
import { useToast } from '@/components/ui/toast';
import { EMPLOYMENT_TYPES, WORK_MODES } from '@/features/jobs/lib/options';
import { label } from '@/lib/utils/format';
import { usePreferences, useSavePreferences } from '../queries';
import type { Preferences } from '../types';

/** Job preferences tab. Optional and not scored. */
export function PreferencesForm() {
  const q = usePreferences();
  if (!q.data) return <PageLoader />;
  return <PreferencesEditor key={q.data.etag ?? ''} saved={q.data.data} etag={q.data.etag} />;
}

function PreferencesEditor({ saved, etag }: { saved: Preferences; etag: string | null }) {
  const [p, setP] = useState<Preferences>(saved);
  const save = useSavePreferences();
  const toast = useToast();
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <Card>
      <CardHeader title="Job preferences" description="Optional. Helps recruiters and future recommendations." />
      <form
        className="space-y-5 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(
            {
              body: {
                preferredLocations: p.preferredLocations,
                workModes: p.workModes,
                employmentTypes: p.employmentTypes,
                expectedSalaryMin: p.expectedSalaryMin,
                expectedSalaryCurrency: p.expectedSalaryCurrency,
                availableFrom: p.availableFrom || null,
                openToRelocate: p.openToRelocate,
              },
              etag,
            },
            { onSuccess: () => toast('Preferences saved') },
          );
        }}
      >
        <ErrorAlert error={save.error} />
        <Field label="Preferred locations">
          <TagInput value={p.preferredLocations} onChange={(v) => setP({ ...p, preferredLocations: v })} placeholder="Type a city and press Enter" />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <fieldset>
            <legend className="mb-2 text-[13px] font-medium">Work modes</legend>
            <div className="space-y-2">
              {WORK_MODES.map((m) => (
                <Checkbox key={m} label={label(m)} checked={p.workModes.includes(m)} onChange={() => setP({ ...p, workModes: toggle(p.workModes, m) })} />
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-[13px] font-medium">Job types</legend>
            <div className="space-y-2">
              {EMPLOYMENT_TYPES.map((m) => (
                <Checkbox key={m} label={label(m)} checked={p.employmentTypes.includes(m)} onChange={() => setP({ ...p, employmentTypes: toggle(p.employmentTypes, m) })} />
              ))}
            </div>
          </fieldset>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Expected salary (min, per year)">
            <Input
              type="number"
              min={0}
              value={p.expectedSalaryMin ?? ''}
              onChange={(e) => setP({ ...p, expectedSalaryMin: e.target.value === '' ? null : Number(e.target.value) })}
            />
          </Field>
          <Field label="Currency">
            <Input value={p.expectedSalaryCurrency} maxLength={3} onChange={(e) => setP({ ...p, expectedSalaryCurrency: e.target.value.toUpperCase() })} />
          </Field>
          <Field label="Available from">
            <Input type="date" value={p.availableFrom ?? ''} onChange={(e) => setP({ ...p, availableFrom: e.target.value || null })} />
          </Field>
        </div>
        <Checkbox label="Open to relocating" checked={p.openToRelocate} onChange={(e) => setP({ ...p, openToRelocate: e.target.checked })} />
        <div className="flex justify-end border-t border-line pt-4">
          <Button type="submit" loading={save.isPending}>
            Save preferences
          </Button>
        </div>
      </form>
    </Card>
  );
}

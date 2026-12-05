'use client';

import { useState, type FormEvent } from 'react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/choice';
import { Modal } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { TagInput } from '@/components/ui/tag-input';
import type { FieldDef } from '../lib/profile-fields';

/** Generic modal form: empty strings become null so optional fields can be cleared. */
export function RecordForm({
  title,
  fields,
  initial,
  onClose,
  onSubmit,
}: {
  title: string;
  fields: FieldDef[];
  initial: Record<string, unknown>;
  onClose: () => void;
  onSubmit: (values: Record<string, unknown>) => Promise<void>;
}) {
  const [values, setValues] = useState<Record<string, unknown>>(() =>
    Object.fromEntries(fields.map((f) => [f.name, initial[f.name] ?? (f.type === 'checkbox' ? false : f.type === 'tags' ? [] : '')])),
  );
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const set = (name: string, v: unknown) => setValues((s) => ({ ...s, [name]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {};
      for (const f of fields) {
        const v = values[f.name];
        if (typeof v === 'string') {
          const t = v.trim();
          if (t) body[f.name] = t;
          else if (!('required' in f && f.required) && initial[f.name] != null) body[f.name] = null;
        } else body[f.name] = v;
      }
      await onSubmit(body);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      wide
      footer={
        <>
          <Button variant="outline" onClick={onClose} type="button">
            Cancel
          </Button>
          <Button type="submit" form="record-form" loading={busy}>
            Save
          </Button>
        </>
      }
    >
      <form id="record-form" onSubmit={submit} className="grid grid-cols-2 gap-4">
        <ErrorAlert error={error} className="col-span-2" />
        {fields.map((f) => {
          const span = 'half' in f && f.half ? 'col-span-2 sm:col-span-1' : 'col-span-2';
          const v = values[f.name];
          switch (f.type) {
            case 'textarea':
              return (
                <Field key={f.name} label={f.label} required={f.required} className={span}>
                  <Textarea rows={4} value={String(v ?? '')} onChange={(e) => set(f.name, e.target.value)} required={f.required} maxLength={f.max} placeholder={f.placeholder} />
                </Field>
              );
            case 'select':
              return (
                <Field key={f.name} label={f.label} required={f.required} className={span}>
                  <Select value={String(v ?? '')} onChange={(e) => set(f.name, e.target.value)} required={f.required}>
                    <option value="">Select…</option>
                    {f.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              );
            case 'checkbox':
              return (
                <div key={f.name} className="col-span-2">
                  <Checkbox label={f.label} description={f.description} checked={!!v} onChange={(e) => set(f.name, e.target.checked)} />
                </div>
              );
            case 'tags':
              return (
                <Field key={f.name} label={f.label} className="col-span-2" hint="Press Enter after each one">
                  <TagInput value={(v as string[]) ?? []} onChange={(t) => set(f.name, t)} placeholder={f.placeholder} max={30} />
                </Field>
              );
            default:
              return (
                <Field key={f.name} label={f.label} required={f.required} className={span}>
                  <Input
                    type={f.type}
                    value={String(v ?? '')}
                    onChange={(e) => set(f.name, e.target.value)}
                    required={f.required}
                    placeholder={f.type === 'url' ? 'https://' : f.placeholder}
                    maxLength={f.max}
                  />
                </Field>
              );
          }
        })}
      </form>
    </Modal>
  );
}

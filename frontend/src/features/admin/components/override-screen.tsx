'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/choice';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { KeyValue } from '@/components/ui/key-value';
import { PageLoader } from '@/components/ui/spinner';
import { useToast } from '@/components/ui/toast';
import { routes } from '@/config/routes';
import { useSession } from '@/features/auth/components/auth-provider';
import { label } from '@/lib/utils/format';
import { OVERRIDE_ACTIONS } from '../lib/settings';
import { useAdminCompany, useApplyOverride, usePlacement } from '../queries';
import type { OverrideTarget } from '../types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIN_REASON = 20;

/**
 * /admin/overrides/new (Figma "Audited override"): bypass a state machine for one record, with a
 * written reason. Prefilled by ?targetType=&targetId= from the company and student pages.
 */
export function OverrideScreen() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Override />
    </Suspense>
  );
}

function Override() {
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const { me } = useSession();
  const isMaster = me?.role === 'MASTER_ADMIN';
  const [targetType, setTargetType] = useState<OverrideTarget>((params.get('targetType') as OverrideTarget) || 'COMPANY');
  const [targetId, setTargetId] = useState(params.get('targetId') ?? '');
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const override = useApplyOverride();
  const spec = OVERRIDE_ACTIONS[targetType];
  const id = targetId.trim();
  const validId = UUID.test(id);

  // Current state, where the API can show it.
  const application = usePlacement(targetType === 'APPLICATION' && validId ? id : undefined);
  const company = useAdminCompany(targetType === 'COMPANY' && validId ? id : '');
  const app = application.data?.data;
  const co = targetType === 'COMPANY' && validId ? company.data?.data : undefined;
  const current = targetType === 'APPLICATION' ? app && label(app.stage) : targetType === 'COMPANY' ? co && label(co.status) : undefined;
  const blocked = targetType === 'APPLICATION' && !isMaster;
  const back = co ? routes.admin.company(co.companyId) : app ? routes.admin.student(app.student.id) : routes.admin.overview;

  const submit = () =>
    override.mutate(
      { targetType, targetId: id, action: spec.action, payload: { [spec.key]: value }, reason: reason.trim() },
      {
        onSuccess: () => {
          toast('Override applied and recorded in the audit trail');
          router.push(back);
        },
      },
    );

  return (
    <>
      <PageHeader eyebrow={`${isMaster ? 'Master admin' : 'HiLabs HR'} / Audit trail`} title="Audited override" description="Change one record outside its normal rules. Every override is recorded and the company is notified." back={{ href: back, label: 'Back' }} />
      <Alert tone="error" title="P1 · Restricted action" className="mb-6">
        Use an override only when the normal flow cannot fix the record. Application overrides are for the master admin only.
      </Alert>

      <div className="space-y-6">
        <Step n="01" title="Select target">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Target type" required>
              <Select
                value={targetType}
                onChange={(e) => {
                  setTargetType(e.target.value as OverrideTarget);
                  setValue('');
                  setConfirmed(false);
                }}
              >
                <option value="COMPANY">Company status</option>
                <option value="JOB">Job status</option>
                <option value="MEMBERSHIP">Member role</option>
                <option value="APPLICATION">Application stage</option>
              </Select>
            </Field>
            <Field label="Target ID" required hint={id && !validId ? 'Not a valid ID' : 'Copy it from the audit trail or the page address.'}>
              <Input
                value={targetId}
                invalid={!!id && !validId}
                onChange={(e) => {
                  setTargetId(e.target.value);
                  setConfirmed(false);
                }}
                placeholder="00000000-0000-0000-0000-000000000000"
                className="font-mono"
              />
            </Field>
            <Field label="Action" required>
              <Select value={value} onChange={(e) => setValue(e.target.value)}>
                <option value="">Set {spec.key} to…</option>
                {spec.values.map((v) => (
                  <option key={v} value={v}>
                    {label(v)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {blocked && (
            <Alert tone="warning" className="mt-4">
              Only the master admin can override an application&apos;s stage.
            </Alert>
          )}
        </Step>

        <Step n="02" title="Review the change">
          <KeyValue
            items={[
              ['Current state', current ?? (validId ? 'Not shown for this target type' : '—')],
              ['Requested state', value ? label(value) : '—'],
              ['Affected person', app ? `${app.student.name} · ${app.job.title} at ${app.company.name}` : co ? co.name : '—'],
              ['Company', app ? app.company.name : co ? co.name : '—'],
            ]}
          />
          {current && value && current === label(value) && (
            <Alert tone="warning" className="mt-4">
              The record is already in this state. The override would change nothing.
            </Alert>
          )}
          {targetType === 'APPLICATION' && (
            <Alert tone="warning" className="mt-4">
              The learner is not notified automatically. Moving an application past Offered can close the job&apos;s other applications.
            </Alert>
          )}
        </Step>

        <Step n="03" title="Document the reason">
          <ErrorAlert error={override.error} className="mb-4" />
          <Field label="Reason" required hint={`${reason.trim().length} / ${MIN_REASON} characters minimum. Stored in the audit trail.`}>
            <Textarea rows={4} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={2000} />
          </Field>
          <div className="mt-4">
            <Checkbox label="I have confirmed the target and the requested state" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button
              variant="danger"
              loading={override.isPending}
              disabled={blocked || !validId || !value || reason.trim().length < MIN_REASON || !confirmed}
              onClick={submit}
            >
              <ShieldAlert className="size-4" /> Apply override
            </Button>
            <Button variant="ghost" href={back}>
              Cancel
            </Button>
          </div>
        </Step>
      </div>
    </>
  );
}

function Step({ n, title, children }: { n: string; title: string; children: React.ReactNode }) {
  return (
    <Card className="p-5 sm:p-6">
      <div className="mb-4 flex items-center gap-3">
        <span className="grid size-9 place-items-center rounded-md bg-danger-50 text-sm font-semibold text-danger">{n}</span>
        <h2 className="text-lg font-semibold text-ink">{title}</h2>
      </div>
      {children}
    </Card>
  );
}

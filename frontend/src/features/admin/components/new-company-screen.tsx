'use client';

import { useState, type ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import { PageHeader } from '@/components/layout/page-header';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/choice';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { TagInput } from '@/components/ui/tag-input';
import { useToast } from '@/components/ui/toast';
import { routes } from '@/config/routes';
import { useSession } from '@/features/auth/components/auth-provider';
import { useCreateCompany, useStaff } from '../queries';

/** Route B (PRD §3.2): HiLabs creates the company; the admin only activates their account. */
export function NewCompanyScreen() {
  const { me } = useSession();
  const staff = useStaff(me?.role === 'MASTER_ADMIN');
  const create = useCreateCompany();
  const router = useRouter();
  const toast = useToast();
  const [f, setF] = useState({ name: '', website: '', location: '', linkedinUrl: '', gstin: '', adminName: '', adminEmail: '', note: '', assignedPortalHrId: '' });
  const [domains, setDomains] = useState<string[]>([]);
  const [checks, setChecks] = useState({ websiteChecked: false, linkedinChecked: false, gstinChecked: false });
  const set = (k: keyof typeof f) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((s) => ({ ...s, [k]: e.target.value }));
  const opt = (v: string) => v.trim() || undefined;

  return (
    <>
      <PageHeader
        back={{ href: routes.admin.companies, label: 'Companies' }}
        eyebrow="Route B"
        title="Add a company"
        description="The company is created active. Its admin receives an activation link to set a password. To let the company fill in its own details instead, send an invitation link."
      />
      <form
        className="max-w-3xl space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate(
            {
              name: f.name.trim(),
              website: opt(f.website),
              location: opt(f.location),
              linkedinUrl: opt(f.linkedinUrl),
              gstin: opt(f.gstin),
              emailDomains: domains,
              admin: { name: f.adminName.trim(), email: f.adminEmail.trim() },
              verificationChecklist: checks,
              note: opt(f.note),
              assignedPortalHrId: opt(f.assignedPortalHrId),
            },
            {
              onSuccess: (companyId) => {
                toast(`${f.name} created. Activation link sent to ${f.adminEmail}.`);
                router.push(routes.admin.company(companyId));
              },
            },
          );
        }}
      >
        <ErrorAlert error={create.error} />
        <Card>
          <CardHeader title="Company" />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Company name" required className="sm:col-span-2">
              <Input value={f.name} onChange={set('name')} required maxLength={200} />
            </Field>
            <Field label="Website">
              <Input type="url" value={f.website} onChange={set('website')} placeholder="https://" />
            </Field>
            <Field label="Location">
              <Input value={f.location} onChange={set('location')} />
            </Field>
            <Field label="LinkedIn">
              <Input type="url" value={f.linkedinUrl} onChange={set('linkedinUrl')} placeholder="https://" />
            </Field>
            <Field label="GSTIN">
              <Input value={f.gstin} onChange={set('gstin')} maxLength={15} className="uppercase" />
            </Field>
            <Field label="Email domains" className="sm:col-span-2" hint="Free-mail domains are refused.">
              <TagInput value={domains} onChange={setDomains} placeholder="northstar.com" max={10} />
            </Field>
          </div>
        </Card>
        <Card>
          <CardHeader title="Company admin" description="They receive an activation link valid for 24 hours." />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Name" required>
              <Input value={f.adminName} onChange={set('adminName')} required maxLength={100} />
            </Field>
            <Field label="Email" required>
              <Input type="email" value={f.adminEmail} onChange={set('adminEmail')} required />
            </Field>
          </div>
        </Card>
        <Card>
          <CardHeader title="Background check" description="Record what you verified before onboarding (no documents are uploaded)." />
          <div className="space-y-3 p-5">
            <Checkbox label="Website checked" checked={checks.websiteChecked} onChange={(e) => setChecks({ ...checks, websiteChecked: e.target.checked })} />
            <Checkbox label="LinkedIn page checked" checked={checks.linkedinChecked} onChange={(e) => setChecks({ ...checks, linkedinChecked: e.target.checked })} />
            <Checkbox label="GSTIN checked" checked={checks.gstinChecked} onChange={(e) => setChecks({ ...checks, gstinChecked: e.target.checked })} />
            <Field label="Internal note">
              <Textarea rows={3} value={f.note} onChange={set('note')} maxLength={1000} />
            </Field>
            {me?.role === 'MASTER_ADMIN' && (
              <Field label="Assign to HiLabs HR" hint="Defaults to you.">
                <Select value={f.assignedPortalHrId} onChange={set('assignedPortalHrId')}>
                  <option value="">Me</option>
                  {staff.data?.data
                    .filter((s) => s.status === 'ACTIVE' && s.userId !== me.id)
                    .map((s) => (
                      <option key={s.userId} value={s.userId}>
                        {s.name} ({s.email})
                      </option>
                    ))}
                </Select>
              </Field>
            )}
          </div>
        </Card>
        {!checks.websiteChecked && !checks.linkedinChecked && <Alert tone="warning">Tick at least one check you did. It is recorded with the company.</Alert>}
        <div className="flex justify-end">
          <Button type="submit" size="lg" loading={create.isPending}>
            Create company
          </Button>
        </div>
      </form>
    </>
  );
}

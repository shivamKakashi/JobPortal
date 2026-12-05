'use client';

import { useRef, useState, type ChangeEvent } from 'react';
import { Upload } from 'lucide-react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Toggle } from '@/components/ui/choice';
import { Field, Input, Textarea } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { FILE_RULES } from '@/features/files/lib/rules';
import { uploadFile } from '@/features/files/lib/transfer';
import { useFileUrl } from '@/features/files/queries';
import { useUpdateCompany } from '../queries';
import type { Company, CompanyUpdate } from '../types';

/** The company's public profile. Read-only for company HR; admins edit it (If-Match). */
export function CompanyProfileForm({ company, etag, companyId, readOnly }: { company: Company; etag: string | null; companyId: string; readOnly: boolean }) {
  const [f, setF] = useState({
    name: company.name,
    website: company.website ?? '',
    location: company.location ?? '',
    linkedinUrl: company.linkedinUrl ?? '',
    gstin: company.gstin ?? '',
    industry: company.industry ?? '',
    sizeRange: company.sizeRange ?? '',
    description: company.description ?? '',
  });
  const [restrict, setRestrict] = useState(company.restrictHrInvitesToDomains);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [logoStatus, setLogoStatus] = useState<string | null>(null);
  const logoInput = useRef<HTMLInputElement>(null);
  const logo = useFileUrl(company.logoFileId);
  const update = useUpdateCompany(companyId);
  const toast = useToast();
  const set = (k: keyof typeof f) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((s) => ({ ...s, [k]: e.target.value }));
  const orNull = (v: string) => v.trim() || null;

  const save = async (body: CompanyUpdate, msg: string) => {
    await update.mutateAsync({ body, etag });
    toast(msg);
  };

  return (
    <form
      className="space-y-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await save(
            {
              name: f.name.trim(),
              website: orNull(f.website),
              location: orNull(f.location),
              linkedinUrl: orNull(f.linkedinUrl),
              gstin: orNull(f.gstin),
              industry: orNull(f.industry),
              sizeRange: orNull(f.sizeRange),
              description: orNull(f.description),
              restrictHrInvitesToDomains: restrict,
            },
            'Company profile saved',
          );
        } catch (err) {
          setError(err);
        } finally {
          setBusy(false);
        }
      }}
    >
      <ErrorAlert error={error} />
      <Card>
        <CardHeader title="About the company" />
        <fieldset disabled={readOnly} className="grid gap-4 p-5 sm:grid-cols-2">
          <div className="flex items-center gap-4 sm:col-span-2">
            {logo.data ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo.data} alt="Company logo" className="size-16 rounded-sm border border-line object-contain" />
            ) : (
              <span className="grid size-16 place-items-center rounded-sm bg-navy text-lg font-bold text-white">{company.name.slice(0, 2).toUpperCase()}</span>
            )}
            {!readOnly && (
              <div>
                <input
                  ref={logoInput}
                  type="file"
                  className="hidden"
                  accept={FILE_RULES.COMPANY_LOGO.accept}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setError(null);
                    try {
                      const info = await uploadFile(file, 'COMPANY_LOGO', setLogoStatus);
                      await save({ logoFileId: info.fileId }, 'Logo updated');
                    } catch (err) {
                      setError(err);
                    } finally {
                      setLogoStatus(null);
                    }
                  }}
                />
                <Button type="button" variant="outline" size="sm" loading={!!logoStatus} onClick={() => logoInput.current?.click()}>
                  <Upload className="size-4" /> {logoStatus ?? 'Upload logo'}
                </Button>
                <p className="mt-1 text-xs text-muted">{FILE_RULES.COMPANY_LOGO.label}</p>
              </div>
            )}
          </div>
          <Field label="Company name" required>
            <Input value={f.name} onChange={set('name')} required maxLength={200} />
          </Field>
          <Field label="Industry">
            <Input value={f.industry} onChange={set('industry')} maxLength={100} />
          </Field>
          <Field label="Website">
            <Input type="url" value={f.website} onChange={set('website')} placeholder="https://" />
          </Field>
          <Field label="LinkedIn">
            <Input type="url" value={f.linkedinUrl} onChange={set('linkedinUrl')} placeholder="https://" />
          </Field>
          <Field label="Location">
            <Input value={f.location} onChange={set('location')} maxLength={200} />
          </Field>
          <Field label="Company size">
            <Input value={f.sizeRange} onChange={set('sizeRange')} maxLength={40} placeholder="51–200" />
          </Field>
          <Field label="GSTIN">
            <Input value={f.gstin} onChange={set('gstin')} maxLength={15} className="uppercase" />
          </Field>
          <Field label="Description" className="sm:col-span-2">
            <Textarea rows={6} value={f.description} onChange={set('description')} maxLength={5000} />
          </Field>
        </fieldset>
      </Card>
      <Card className="flex items-center justify-between gap-4 p-5">
        <div>
          <div className="font-semibold">Only invite recruiters on our domains</div>
          <p className="text-[13px] text-muted">When on, HR invitations to other email domains are refused.</p>
        </div>
        <Toggle checked={restrict} onChange={setRestrict} disabled={readOnly} label="Restrict HR invites to company domains" />
      </Card>
      {!readOnly && (
        <div className="flex justify-end">
          <Button type="submit" loading={busy}>
            Save company profile
          </Button>
        </div>
      )}
    </form>
  );
}


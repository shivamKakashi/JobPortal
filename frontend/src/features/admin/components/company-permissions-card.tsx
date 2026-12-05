'use client';

import { useState } from 'react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/choice';
import { Field, Input, Select } from '@/components/ui/input';
import { TagInput } from '@/components/ui/tag-input';
import { useToast } from '@/components/ui/toast';
import { usePrograms } from '@/features/catalog/queries';
import type { LearnerType } from '@/features/student-profile/types';
import { label } from '@/lib/utils/format';
import { useUpdatePermissions } from '../queries';
import type { AdminCompany } from '../types';

/** When contact details unlock and which learners the company may search (If-Match). */
export function CompanyPermissionsCard({ company, etag }: { company: AdminCompany; etag: string | null }) {
  const programs = usePrograms();
  const update = useUpdatePermissions(company.companyId);
  const [stage, setStage] = useState(company.contactRevealStage);
  const [years, setYears] = useState(company.talentScope.batchYears.map(String));
  const [cohorts, setCohorts] = useState(company.talentScope.cohorts);
  const [types, setTypes] = useState<LearnerType[]>(company.talentScope.learnerTypes);
  const [programIds, setProgramIds] = useState(company.talentScope.programIds);
  const [reason, setReason] = useState('');
  const toast = useToast();
  const toggle = <T,>(l: T[], v: T) => (l.includes(v) ? l.filter((x) => x !== v) : [...l, v]);

  return (
    <Card accent>
      <CardHeader title="Permissions" description="When contact details unlock, and which learners this company can find. Empty means all." />
      <div className="space-y-4 p-5">
        <ErrorAlert error={update.error} />
        <Field label="Reveal email and phone from">
          <Select value={stage} onChange={(e) => setStage(e.target.value as typeof stage)}>
            {(['APPLIED', 'SHORTLISTED', 'INTERVIEW', 'OFFERED'] as const).map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Batch years">
          <TagInput value={years} onChange={(v) => setYears(v.filter((x) => /^\d{4}$/.test(x)))} placeholder="Year + Enter" />
        </Field>
        <Field label="Cohorts">
          <TagInput value={cohorts} onChange={setCohorts} placeholder="Oct-2026 + Enter" />
        </Field>
        <div className="space-y-2">
          <div className="text-[13px] font-medium">Learner types</div>
          {(['ENROLLED', 'PLACEMENT_SUPPORT'] as LearnerType[]).map((t) => (
            <Checkbox key={t} label={label(t)} checked={types.includes(t)} onChange={() => setTypes(toggle(types, t))} />
          ))}
        </div>
        <div className="space-y-2">
          <div className="text-[13px] font-medium">Programs</div>
          <div className="max-h-36 space-y-2 overflow-y-auto">
            {programs.data?.data.map((p) => (
              <Checkbox key={p.programId} label={p.name} checked={programIds.includes(p.programId)} onChange={() => setProgramIds(toggle(programIds, p.programId))} />
            ))}
          </div>
        </div>
        <Field label="Reason" required hint="At least 10 characters. The company admins are notified.">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <Button
          className="w-full"
          loading={update.isPending}
          disabled={reason.trim().length < 10}
          onClick={() =>
            update.mutate(
              { body: { contactRevealStage: stage, talentScope: { batchYears: years.map(Number), cohorts, learnerTypes: types, programIds }, reason: reason.trim() }, etag },
              {
                onSuccess: () => {
                  setReason('');
                  toast('Permissions updated');
                },
              },
            )
          }
        >
          Save permissions
        </Button>
      </div>
    </Card>
  );
}

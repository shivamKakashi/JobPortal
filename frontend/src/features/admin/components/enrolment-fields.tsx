'use client';

import { Field, Input, Select } from '@/components/ui/input';
import { usePrograms } from '@/features/catalog/queries';
import type { LearnerType } from '@/features/student-profile/types';
import type { EnrolmentDraft } from '../lib/enrolment';

/** Learner type, program, cohort and batch year: used by imports, single entries and corrections. */
export function EnrolmentFields({ value, onChange }: { value: EnrolmentDraft; onChange: (v: EnrolmentDraft) => void }) {
  const programs = usePrograms();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Learner type">
        <Select value={value.learnerType} onChange={(e) => onChange({ ...value, learnerType: e.target.value as LearnerType })}>
          <option value="">Enrolled (default)</option>
          <option value="ENROLLED">Enrolled</option>
          <option value="PLACEMENT_SUPPORT">Placement support</option>
        </Select>
      </Field>
      <Field label="Program" hint="Required for enrolled learners">
        <Select value={value.programCode} onChange={(e) => onChange({ ...value, programCode: e.target.value })} disabled={value.learnerType === 'PLACEMENT_SUPPORT'}>
          <option value="">—</option>
          {programs.data?.data
            .filter((p) => p.status !== 'COMPLETED')
            .map((p) => (
              <option key={p.programId} value={p.code}>
                {p.code} · {p.name}
              </option>
            ))}
        </Select>
      </Field>
      <Field label="Cohort">
        <Input value={value.cohort} onChange={(e) => onChange({ ...value, cohort: e.target.value })} placeholder="Oct-2026" />
      </Field>
      <Field label="Batch year">
        <Input type="number" value={value.batchYear} onChange={(e) => onChange({ ...value, batchYear: e.target.value })} placeholder="2027" />
      </Field>
    </div>
  );
}

'use client';

import { useState } from 'react';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/choice';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { TagInput } from '@/components/ui/tag-input';
import { SkillPicker } from '@/features/catalog/components/skill-picker';
import { usePrograms } from '@/features/catalog/queries';
import type { Skill } from '@/features/catalog/types';
import type { LearnerType } from '@/features/student-profile/types';
import { cn } from '@/lib/utils/cn';
import { fromLocalInput, label, toLocalInput } from '@/lib/utils/format';
import { EMPLOYMENT_TYPES, WORK_MODES } from '../lib/options';
import type { CompanyJob, EmploymentType, JobDraft, WorkMode } from '../types';

type SkillWithFlag = Skill & { mandatory: boolean };

function twoWeeksFromNow() {
  const d = new Date(Date.now() + 14 * 86_400_000);
  d.setHours(23, 59, 0, 0);
  return d.toISOString();
}

/** Create/edit form for a job (PRD §8.9). Publishing needs a future deadline and at least one skill. */
export function JobForm({ job, submitLabel, onSubmit }: { job?: CompanyJob; submitLabel: string; onSubmit: (v: JobDraft) => Promise<void> }) {
  const programs = usePrograms();
  const [title, setTitle] = useState(job?.title ?? '');
  const [description, setDescription] = useState(job?.description ?? '');
  const [employmentType, setEmploymentType] = useState<EmploymentType>(job?.employmentType ?? 'FULL_TIME');
  const [workMode, setWorkMode] = useState<WorkMode>(job?.workMode ?? 'ONSITE');
  const [locations, setLocations] = useState<string[]>(job?.locations ?? []);
  const [openings, setOpenings] = useState(job?.openings ?? 1);
  const [showSalary, setShowSalary] = useState(!!job?.salary);
  const [salary, setSalary] = useState({
    min: job?.salary?.min ? String(Number(job.salary.min)) : '',
    max: job?.salary?.max ? String(Number(job.salary.max)) : '',
    currency: job?.salary?.currency ?? 'INR',
    period: job?.salary?.period ?? 'YEAR',
    visible: job?.salary?.visible ?? true,
  });
  const [skills, setSkills] = useState<SkillWithFlag[]>(job?.skills.map((s) => ({ skillId: s.skillId, name: s.name, mandatory: s.mandatory })) ?? []);
  const [minExp, setMinExp] = useState(job?.minExperienceMonths ?? 0);
  const [countInternships, setCountInternships] = useState(job?.countInternships ?? false);
  const [batchYears, setBatchYears] = useState<string[]>(job?.eligibility.batchYears.map(String) ?? []);
  const [programIds, setProgramIds] = useState<string[]>(job?.eligibility.programIds ?? []);
  const [learnerTypes, setLearnerTypes] = useState<LearnerType[]>(job?.eligibility.learnerTypes ?? []);
  const [deadline, setDeadline] = useState(() => toLocalInput(job?.applicationDeadline ?? twoWeeksFromNow()));
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const years = batchYears.map(Number).filter((n) => Number.isInteger(n) && n > 1990 && n < 2100);
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        employmentType,
        workMode,
        locations,
        openings: Number(openings) || 1,
        salary:
          showSalary && (salary.min || salary.max)
            ? { min: salary.min || null, max: salary.max || null, currency: salary.currency.toUpperCase(), period: salary.period, visible: salary.visible }
            : null,
        skills: skills.map((s) => ({ skillId: s.skillId, mandatory: s.mandatory })),
        minExperienceMonths: Number(minExp) || 0,
        countInternships,
        eligibility: { batchYears: years, programIds, learnerTypes },
        applicationDeadline: fromLocalInput(deadline),
      });
    } catch (err) {
      setError(err);
      setBusy(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setBusy(false);
  }

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <form onSubmit={submit} className="space-y-6">
      <ErrorAlert error={error} />
      {job?.status === 'PUBLISHED' && (
        <Alert tone="info">This job is live. Changing skills or minimum experience re-checks who is qualified among its applicants.</Alert>
      )}

      <Card>
        <CardHeader title="Role" />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Job title" required className="sm:col-span-2">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={3} maxLength={200} placeholder="Backend Developer Intern" />
          </Field>
          <Field label="Description" required className="sm:col-span-2" hint="Responsibilities, requirements, perks, interview process.">
            <Textarea rows={10} value={description} onChange={(e) => setDescription(e.target.value)} required maxLength={20000} />
          </Field>
          <Field label="Job type" required>
            <Select value={employmentType} onChange={(e) => setEmploymentType(e.target.value as EmploymentType)}>
              {EMPLOYMENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {label(t)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Work mode" required>
            <Select value={workMode} onChange={(e) => setWorkMode(e.target.value as WorkMode)}>
              {WORK_MODES.map((t) => (
                <option key={t} value={t}>
                  {label(t)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Locations">
            <TagInput value={locations} onChange={setLocations} placeholder="Pune, Bengaluru…" />
          </Field>
          <Field label="Openings" required>
            <Input type="number" min={1} max={10000} value={openings} onChange={(e) => setOpenings(Number(e.target.value))} required />
          </Field>
          <Field label="Application deadline" required hint="The job closes automatically at this time.">
            <Input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} required />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Skills and experience" description="Applicants who have every required skill and the minimum experience are marked Qualified. It never blocks anyone from applying." />
        <div className="space-y-5 p-5">
          <SkillPicker
            value={skills}
            onChange={(next) => setSkills(next.map((s) => ({ ...s, mandatory: (s as SkillWithFlag).mandatory ?? false })))}
            max={30}
            placeholder="Add skills from the HiLabs catalog…"
            renderChip={(s, remove) => {
              const sk = skills.find((x) => x.skillId === s.skillId)!;
              return (
                <span className={cn('inline-flex items-center overflow-hidden rounded-sm border text-[13px] font-medium', sk.mandatory ? 'border-navy bg-navy text-white' : 'border-brand-100 bg-brand-50 text-brand-700')}>
                  <button
                    type="button"
                    className="px-2.5 py-1"
                    title="Click to toggle required"
                    onClick={() => setSkills(skills.map((x) => (x.skillId === s.skillId ? { ...x, mandatory: !x.mandatory } : x)))}
                  >
                    {s.name}
                    <span className={cn('ml-1.5 text-[10px] uppercase', sk.mandatory ? 'text-brand' : 'text-brand-700/60')}>{sk.mandatory ? 'Required' : 'Nice to have'}</span>
                  </button>
                  <button type="button" onClick={remove} className="border-l border-current/20 px-2 py-1 opacity-70 hover:opacity-100" aria-label={`Remove ${s.name}`}>
                    ×
                  </button>
                </span>
              );
            }}
          />
          <p className="text-xs text-muted">Click a skill to switch it between Required and Nice to have. At least one skill is needed to publish.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Minimum experience (months)" hint="0 for freshers">
              <Input type="number" min={0} max={600} value={minExp} onChange={(e) => setMinExp(Number(e.target.value))} />
            </Field>
            <div className="pt-7">
              <Checkbox label="Count internships towards experience" checked={countInternships} onChange={(e) => setCountInternships(e.target.checked)} />
            </div>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Salary"
          actions={<Checkbox label="Add salary" checked={showSalary} onChange={(e) => setShowSalary(e.target.checked)} />}
        />
        {showSalary && (
          <div className="grid gap-4 p-5 sm:grid-cols-4">
            <Field label="Minimum">
              <Input type="number" min={0} value={salary.min} onChange={(e) => setSalary({ ...salary, min: e.target.value })} />
            </Field>
            <Field label="Maximum">
              <Input type="number" min={0} value={salary.max} onChange={(e) => setSalary({ ...salary, max: e.target.value })} />
            </Field>
            <Field label="Currency">
              <Input value={salary.currency} maxLength={3} onChange={(e) => setSalary({ ...salary, currency: e.target.value })} />
            </Field>
            <Field label="Per">
              <Select value={salary.period ?? 'YEAR'} onChange={(e) => setSalary({ ...salary, period: e.target.value as 'YEAR' })}>
                <option value="HOUR">Hour</option>
                <option value="MONTH">Month</option>
                <option value="YEAR">Year</option>
              </Select>
            </Field>
            <div className="sm:col-span-4">
              <Checkbox label="Show salary to students" checked={salary.visible} onChange={(e) => setSalary({ ...salary, visible: e.target.checked })} />
            </div>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="Who can apply" description="Leave everything empty to open the job to all HiLabs learners. Students outside these rules do not see the job." />
        <div className="grid gap-5 p-5 sm:grid-cols-3">
          <Field label="Batch years" hint="e.g. 2026, 2027">
            <TagInput value={batchYears} onChange={(v) => setBatchYears(v.filter((x) => /^\d{4}$/.test(x)))} placeholder="Year + Enter" />
          </Field>
          <fieldset>
            <legend className="mb-1.5 text-[13px] font-medium">Learner types</legend>
            <div className="space-y-2">
              {(['ENROLLED', 'PLACEMENT_SUPPORT'] as LearnerType[]).map((t) => (
                <Checkbox key={t} label={label(t)} checked={learnerTypes.includes(t)} onChange={() => setLearnerTypes(toggle(learnerTypes, t))} />
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-1.5 text-[13px] font-medium">Programs</legend>
            <div className="max-h-40 space-y-2 overflow-y-auto">
              {(programs.data?.data ?? []).map((p) => (
                <Checkbox key={p.programId} label={`${p.name}`} description={p.code} checked={programIds.includes(p.programId)} onChange={() => setProgramIds(toggle(programIds, p.programId))} />
              ))}
              {programs.data?.data.length === 0 && <p className="text-xs text-muted">No programs yet.</p>}
            </div>
          </fieldset>
        </div>
      </Card>

      <div className="sticky bottom-0 -mx-1 flex justify-end gap-2 bg-paper/90 px-1 py-3 backdrop-blur">
        <Button type="submit" size="lg" loading={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

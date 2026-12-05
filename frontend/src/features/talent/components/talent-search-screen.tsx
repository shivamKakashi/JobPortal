'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Search, UserSearch, X } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { ErrorAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/input';
import { LoadMore } from '@/components/ui/load-more';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { routes } from '@/config/routes';
import { SkillPicker } from '@/features/catalog/components/skill-picker';
import { usePrograms } from '@/features/catalog/queries';
import type { Skill } from '@/features/catalog/types';
import { CompanyStatusBanner } from '@/features/companies/components/company-status';
import { useCompany } from '@/features/companies/hooks/use-company';
import type { LearnerType } from '@/features/student-profile/types';
import { experienceText, initials, label } from '@/lib/utils/format';
import { useTalentSearch } from '../queries';

/** /company/[companyId]/talent: search discoverable learners by skills and filters. */
export function TalentSearchScreen() {
  const { companyId, company, isActive } = useCompany();
  const programs = usePrograms();
  const [skills, setSkills] = useState<Skill[]>([]);
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [programId, setProgramId] = useState('');
  const [learnerType, setLearnerType] = useState<LearnerType | ''>('');
  const [batchYear, setBatchYear] = useState('');
  const [cohort, setCohort] = useState('');
  const [location, setLocation] = useState('');
  const [minExp, setMinExp] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);

  const active = isActive;
  const list = useTalentSearch(
    companyId,
    {
    skillIds: skills.length ? skills.map((s) => s.skillId).join(',') : undefined,
    query: query || undefined,
    programId: programId || undefined,
    learnerType: learnerType || undefined,
    batchYear: batchYear || undefined,
    cohort: cohort.trim() || undefined,
    location: location.trim() || undefined,
    minTotalExperienceMonths: minExp || undefined,
    limit: 24,
    },
    active,
  );
  const clear = () => {
    setSkills([]);
    setProgramId('');
    setLearnerType('');
    setBatchYear('');
    setCohort('');
    setLocation('');
    setMinExp('');
  };

  return (
    <>
      <PageHeader
        eyebrow="Talent"
        title="Search HiLabs talent"
        description="Discoverable learners whose profiles are placement ready. Contact details stay hidden; invite them to apply to one of your jobs."
      />
      {company.data && <CompanyStatusBanner status={company.data.data.status} />}

      <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside>
          <Card className="space-y-4 p-5">
            <Field label="Skills" hint="Learners who have all of them">
              <SkillPicker value={skills} onChange={setSkills} max={10} />
            </Field>
            <Field label="Program">
              <Select value={programId} onChange={(e) => setProgramId(e.target.value)}>
                <option value="">Any</option>
                {programs.data?.data.map((p) => (
                  <option key={p.programId} value={p.programId}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Learner type">
              <Select value={learnerType} onChange={(e) => setLearnerType(e.target.value as LearnerType | '')}>
                <option value="">Any</option>
                <option value="ENROLLED">Enrolled</option>
                <option value="PLACEMENT_SUPPORT">Placement support</option>
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Batch year">
                <Input type="number" value={batchYear} onChange={(e) => setBatchYear(e.target.value)} placeholder="2027" />
              </Field>
              <Field label="Cohort">
                <Input value={cohort} onChange={(e) => setCohort(e.target.value)} placeholder="Oct-2026" />
              </Field>
            </div>
            <Field label="Location">
              <Input value={location} onChange={(e) => setLocation(e.target.value)} />
            </Field>
            <Field label="Minimum experience (months)">
              <Input type="number" min={0} value={minExp} onChange={(e) => setMinExp(e.target.value)} />
            </Field>
            <Button variant="ghost" size="sm" onClick={clear}>
              <X className="size-4" /> Clear filters
            </Button>
          </Card>
        </aside>

        <section className="min-w-0">
          <div className="relative mb-4">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted" />
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search headlines and bios" className="h-12 pl-11" />
          </div>
          <ErrorAlert error={list.error} className="mb-4" />
          {!active ? null : list.isLoading ? (
            <PageLoader label="Searching talent…" />
          ) : list.items.length === 0 ? (
            <Card>
              <EmptyState icon={<UserSearch className="size-5" />} title="No learners match">
                Try fewer skills or filters. Only learners who are discoverable and above the talent-search threshold appear.
              </EmptyState>
            </Card>
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              {list.items.map((t) => (
                <Link key={t.studentId} href={routes.company.talentProfile(companyId, t.studentId)} className="group">
                  <Card className="h-full p-5 transition-shadow group-hover:border-ink/25 group-hover:shadow-sm">
                    <div className="flex items-start gap-3">
                      <span className="grid size-11 shrink-0 place-items-center rounded-sm bg-navy text-sm font-bold text-white">
                        {initials(t.name)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold group-hover:text-brand">{t.name}</span>
                          <span className="text-xs text-muted tabular-nums">{t.profileCompletion}%</span>
                        </div>
                        <div className="truncate text-[13px] text-muted">{t.headline ?? '—'}</div>
                      </div>
                    </div>
                    <div className="mt-3 text-xs text-muted">
                      {[t.program ?? label(t.learnerType), t.cohort, t.batchYear && `Batch ${t.batchYear}`, t.location, experienceText(t.totalExperienceMonths)].filter(Boolean).join(' · ')}
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {t.skills.slice(0, 6).map((s) => (
                        <Badge key={s} tone="blue">
                          {s}
                        </Badge>
                      ))}
                      {t.skills.length > 6 && <Badge>+{t.skills.length - 6}</Badge>}
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          )}
          <LoadMore hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()} />
        </section>
      </div>
    </>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/input';
import { LoadMore } from '@/components/ui/load-more';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { SkillPicker } from '@/features/catalog/components/skill-picker';
import type { Skill } from '@/features/catalog/types';
import { label } from '@/lib/utils/format';
import { EMPLOYMENT_TYPES, WORK_MODES } from '../lib/options';
import { useJobSearch } from '../queries';
import { JobCard } from './job-card';

/** /jobs: search and filter the jobs this student is eligible for. */
export function DiscoverJobsScreen() {
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [workMode, setWorkMode] = useState('');
  const [employmentType, setEmploymentType] = useState('');
  const [location, setLocation] = useState('');
  const [sort, setSort] = useState<'recent' | 'deadline'>('recent');
  const [skills, setSkills] = useState<Skill[]>([]);
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);

  const list = useJobSearch({
    query: query || undefined,
    workMode: workMode || undefined,
    employmentType: employmentType || undefined,
    location: location.trim() || undefined,
    skillIds: skills.length ? skills.map((s) => s.skillId).join(',') : undefined,
    sort,
    limit: 20,
  });

  const activeFilters = [workMode, employmentType, location.trim(), skills.length ? 'skills' : ''].filter(Boolean).length;
  const clear = () => {
    setWorkMode('');
    setEmploymentType('');
    setLocation('');
    setSkills([]);
  };

  const filters = (
    <div className="space-y-4">
      <Field label="Work mode">
        <Select value={workMode} onChange={(e) => setWorkMode(e.target.value)}>
          <option value="">Any</option>
          {WORK_MODES.map((m) => (
            <option key={m} value={m}>
              {label(m)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Job type">
        <Select value={employmentType} onChange={(e) => setEmploymentType(e.target.value)}>
          <option value="">Any</option>
          {EMPLOYMENT_TYPES.map((m) => (
            <option key={m} value={m}>
              {label(m)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Location">
        <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Pune" />
      </Field>
      <Field label="Skills" hint="Jobs that ask for all of these.">
        <SkillPicker value={skills} onChange={setSkills} max={10} />
      </Field>
      {activeFilters > 0 && (
        <Button variant="ghost" size="sm" onClick={clear}>
          <X className="size-4" /> Clear filters
        </Button>
      )}
    </div>
  );

  return (
    <>
      <PageHeader eyebrow="Jobs" title="Find your next role" description="Open roles from verified HiLabs partner companies that you are eligible for." />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted" />
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search by title, company or skill" className="h-12 pl-11 text-[15px]" />
        </div>
        <div className="flex gap-2">
          <Select value={sort} onChange={(e) => setSort(e.target.value as 'recent' | 'deadline')} className="h-12 w-44">
            <option value="recent">Newest first</option>
            <option value="deadline">Closing soonest</option>
          </Select>
          <Button variant="outline" className="h-12 lg:hidden" onClick={() => setShowFilters((s) => !s)}>
            <SlidersHorizontal className="size-4" /> Filters{activeFilters ? ` (${activeFilters})` : ''}
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className={showFilters ? 'block' : 'hidden lg:block'}>
          <Card className="p-5">
            <div className="mb-4 text-sm font-semibold">Filters</div>
            {filters}
          </Card>
        </aside>
        <section className="min-w-0">
          <ErrorAlert error={list.error} className="mb-4" />
          {list.isLoading ? (
            <PageLoader label="Searching jobs…" />
          ) : list.items.length === 0 ? (
            <Card>
              <EmptyState icon={<Search className="size-5" />} title="No jobs match" action={activeFilters ? <Button variant="outline" size="sm" onClick={clear}>Clear filters</Button> : undefined}>
                Try a broader search. Only jobs you are eligible for (program, batch year, learner type) are listed.
              </EmptyState>
            </Card>
          ) : (
            <div className="space-y-3">
              {list.items.map((j) => (
                <JobCard key={j.id} job={j} />
              ))}
              <LoadMore hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()} />
            </div>
          )}
        </section>
      </div>
    </>
  );
}

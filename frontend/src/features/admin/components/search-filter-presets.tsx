'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { TagInput } from '@/components/ui/tag-input';
import { useToast } from '@/components/ui/toast';
import { SkillPicker } from '@/features/catalog/components/skill-picker';
import { useSkillSearch } from '@/features/catalog/queries';
import type { Skill } from '@/features/catalog/types';
import { useSaveSearchFilters, useSearchFilters } from '../queries';
import type { SearchFilters } from '../types';

/** Suggested locations, featured skills and salary bands for job search. */
export function SearchFilterPresets() {
  const q = useSearchFilters();
  const catalog = useSkillSearch('', { limit: 100 });
  if (!q.data || !catalog.data) return null;
  const featured = catalog.data.data.filter((s) => q.data!.data.featuredSkillIds.includes(s.skillId));
  return <SearchFiltersEditor key={JSON.stringify(q.data.data)} saved={q.data.data} featured={featured} />;
}

function SearchFiltersEditor({ saved, featured }: { saved: SearchFilters; featured: Skill[] }) {
  const [locations, setLocations] = useState<string[]>(saved.locations);
  const [skills, setSkills] = useState<Skill[]>(featured);
  const [bands, setBands] = useState<SearchFilters['salaryBands']>(saved.salaryBands);
  const save = useSaveSearchFilters();
  const toast = useToast();
  return (
    <Card className="mt-6">
      <CardHeader title="Search filter presets" description="Suggested locations, featured skills and salary bands shown in job search." />
      <div className="grid gap-6 p-5 lg:grid-cols-3">
        <ErrorAlert error={save.error} className="lg:col-span-3" />
        <Field label="Locations">
          <TagInput value={locations} onChange={setLocations} placeholder="City + Enter" max={200} />
        </Field>
        <Field label="Featured skills">
          <SkillPicker value={skills} onChange={setSkills} max={100} />
        </Field>
        <div>
          <div className="mb-1.5 text-[13px] font-medium">Salary bands (per year)</div>
          <div className="space-y-2">
            {bands.map((b, i) => (
              <div key={i} className="flex gap-1.5">
                <Input value={b.label} onChange={(e) => setBands(bands.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} placeholder="Label" />
                <Input type="number" value={b.min ?? ''} onChange={(e) => setBands(bands.map((x, j) => (j === i ? { ...x, min: e.target.value === '' ? null : Number(e.target.value) } : x)))} placeholder="Min" />
                <Input type="number" value={b.max ?? ''} onChange={(e) => setBands(bands.map((x, j) => (j === i ? { ...x, max: e.target.value === '' ? null : Number(e.target.value) } : x)))} placeholder="Max" />
                <Button variant="ghost" size="sm" onClick={() => setBands(bands.filter((_, j) => j !== i))} aria-label="Remove band">
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={() => setBands([...bands, { label: '', min: null, max: null }])}>
              <Plus className="size-4" /> Add band
            </Button>
          </div>
        </div>
        <div className="flex justify-end lg:col-span-3">
          <Button
            loading={save.isPending}
            onClick={() =>
              save.mutate(
                { locations, featuredSkillIds: skills.map((s) => s.skillId), salaryBands: bands.filter((b) => b.label.trim()) },
                { onSuccess: () => toast('Search presets saved') },
              )
            }
          >
            Save presets
          </Button>
        </div>
      </div>
    </Card>
  );
}

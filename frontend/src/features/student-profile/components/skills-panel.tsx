'use client';

import { useState } from 'react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { PageLoader } from '@/components/ui/spinner';
import { useToast } from '@/components/ui/toast';
import { SkillPicker } from '@/features/catalog/components/skill-picker';
import type { Skill } from '@/features/catalog/types';
import { useMySkills, useSaveSkills } from '../queries';

/** Skills tab: pick from the catalog, then save the whole list (If-Match). */
export function SkillsPanel() {
  const q = useMySkills();
  if (!q.data) return <PageLoader />;
  return <SkillsEditor key={q.data.etag ?? ''} saved={q.data.data} etag={q.data.etag} />;
}

function SkillsEditor({ saved, etag }: { saved: Skill[]; etag: string | null }) {
  const [skills, setSkills] = useState<Skill[]>(saved);
  const save = useSaveSkills();
  const toast = useToast();
  const dirty = JSON.stringify(skills.map((s) => s.skillId).sort()) !== JSON.stringify(saved.map((s) => s.skillId).sort());

  return (
    <Card>
      <CardHeader title="Skills" description={`Worth 15%: 3% per skill up to 5. You have ${skills.length}.`} />
      <div className="space-y-4 p-5">
        <ErrorAlert error={save.error} />
        <SkillPicker value={skills} onChange={setSkills} max={50} placeholder="Search the HiLabs skills catalog…" />
        <p className="text-xs text-muted">Can’t find a skill? Ask HiLabs to add it to the catalog.</p>
        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <Button variant="outline" disabled={!dirty} onClick={() => setSkills(saved)}>
            Discard
          </Button>
          <Button
            disabled={!dirty}
            loading={save.isPending}
            onClick={() => save.mutate({ skillIds: skills.map((s) => s.skillId), etag }, { onSuccess: () => toast('Skills saved') })}
          >
            Save skills
          </Button>
        </div>
      </div>
    </Card>
  );
}

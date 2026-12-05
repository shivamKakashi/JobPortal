'use client';

import { useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { LoadMore } from '@/components/ui/load-more';
import { PageLoader } from '@/components/ui/spinner';
import { useToast } from '@/components/ui/toast';
import { useSkillPages } from '@/features/catalog/queries';
import type { Skill } from '@/features/catalog/types';
import { useAddSkill } from '../queries';
import { SkillDialog } from './skill-dialog';

export function SkillList() {
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<Skill | null>(null);
  const addSkill = useAddSkill();
  const toast = useToast();
  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);
  const list = useSkillPages({ query: query || undefined, limit: 50 });

  return (
    <Card>
      <CardHeader title="Skills" description="Names are unique regardless of case." />
      <div className="space-y-3 border-b border-line p-5">
        <ErrorAlert error={addSkill.error} />
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addSkill.mutate(name.trim(), {
              onSuccess: () => {
                toast(`${name.trim()} added`);
                setName('');
              },
            });
          }}
        >
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New skill, e.g. Kubernetes" required maxLength={60} />
          <Button type="submit" variant="dark">
            <Plus className="size-4" /> Add
          </Button>
        </form>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search skills" className="pl-9" />
        </div>
      </div>
      {list.isLoading ? (
        <PageLoader />
      ) : (
        <div className="flex flex-wrap gap-2 p-5">
          {list.items.map((s) => (
            <button key={s.skillId} onClick={() => setEditing(s)} className="rounded-sm bg-brand-50 px-2.5 py-1 text-[13px] font-medium text-brand-700 hover:bg-brand-100" title="Rename or merge">
              {s.name}
            </button>
          ))}
          {list.items.length === 0 && <p className="text-sm text-muted">No skills found.</p>}
        </div>
      )}
      <LoadMore hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()} />
      {editing && <SkillDialog skill={editing} onClose={() => setEditing(null)} />}
    </Card>
  );
}

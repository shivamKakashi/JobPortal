'use client';

import { useState } from 'react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { useSkillPages } from '@/features/catalog/queries';
import type { Skill } from '@/features/catalog/types';
import { useEditSkill } from '../queries';

/** Rename a skill, or merge a duplicate into the one to keep. */
export function SkillDialog({ skill, onClose }: { skill: Skill; onClose: () => void }) {
  const [mode, setMode] = useState<'rename' | 'merge'>('rename');
  const [name, setName] = useState(skill.name);
  const [target, setTarget] = useState('');
  const options = useSkillPages({ query: target || undefined, limit: 20 }, mode === 'merge');
  const [into, setInto] = useState<Skill | null>(null);
  const edit = useEditSkill(skill.skillId);
  const toast = useToast();

  return (
    <Modal
      open
      onClose={onClose}
      title={skill.name}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={edit.isPending}
            disabled={mode === 'merge' ? !into : !name.trim() || name.trim() === skill.name}
            variant={mode === 'merge' ? 'danger' : 'primary'}
            onClick={() =>
              edit.mutate(mode === 'merge' ? { mergeIntoSkillId: into!.skillId } : { name: name.trim() }, {
                onSuccess: () => {
                  toast(mode === 'merge' ? `Merged into ${into!.name}` : 'Skill renamed');
                  onClose();
                },
              })
            }
          >
            {mode === 'merge' ? 'Merge' : 'Rename'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <ErrorAlert error={edit.error} />
        <Select value={mode} onChange={(e) => setMode(e.target.value as 'rename' | 'merge')}>
          <option value="rename">Rename</option>
          <option value="merge">Merge into another skill (duplicates)</option>
        </Select>
        {mode === 'rename' ? (
          <Field label="New name">
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          </Field>
        ) : (
          <>
            <Input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="Find the skill to keep" />
            <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
              {options.items
                .filter((s) => s.skillId !== skill.skillId)
                .map((s) => (
                  <button
                    key={s.skillId}
                    onClick={() => setInto(s)}
                    className={`rounded-sm px-2.5 py-1 text-[13px] font-medium ${into?.skillId === s.skillId ? 'bg-navy text-white' : 'bg-paper hover:bg-line'}`}
                  >
                    {s.name}
                  </button>
                ))}
            </div>
            <p className="text-xs text-muted">Students and jobs using “{skill.name}” move to the skill you pick, and “{skill.name}” is removed.</p>
          </>
        )}
      </div>
    </Modal>
  );
}

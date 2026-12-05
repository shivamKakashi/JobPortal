'use client';

import { useState } from 'react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import type { Program } from '@/features/catalog/types';
import { useSaveProgram } from '../queries';

export function ProgramDialog({ program, onClose }: { program: Program | null; onClose: () => void }) {
  const [code, setCode] = useState(program?.code ?? '');
  const [name, setName] = useState(program?.name ?? '');
  const [status, setStatus] = useState(program?.status ?? 'ACTIVE');
  const save = useSaveProgram();
  const toast = useToast();
  return (
    <Modal
      open
      onClose={onClose}
      title={program ? `Edit ${program.code}` : 'New program'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="program-form" loading={save.isPending}>
            Save
          </Button>
        </>
      }
    >
      <form
        id="program-form"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(
            program ? { programId: program.programId, name: name.trim(), status } : { code: code.trim(), name: name.trim() },
            {
              onSuccess: () => {
                toast(program ? 'Program updated' : 'Program created');
                onClose();
              },
            },
          );
        }}
      >
        <ErrorAlert error={save.error} />
        <Field label="Code" required hint="Letters, digits, - and _. Used in CSV imports. Cannot change later.">
          <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} required disabled={!!program} pattern="[A-Za-z0-9_-]+" maxLength={40} className="font-mono" />
        </Field>
        <Field label="Name" required>
          <Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} />
        </Field>
        {program && (
          <Field label="Status" hint="Learners in a completed program stay active and discoverable.">
            <Select value={status} onChange={(e) => setStatus(e.target.value as 'ACTIVE')}>
              <option value="ACTIVE">Active</option>
              <option value="COMPLETED">Completed</option>
            </Select>
          </Field>
        )}
      </form>
    </Modal>
  );
}

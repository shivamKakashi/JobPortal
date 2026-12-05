'use client';

import { useState } from 'react';
import { Library, Pencil, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Table } from '@/components/ui/data-table';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { usePrograms } from '@/features/catalog/queries';
import type { Program } from '@/features/catalog/types';
import { ProgramDialog } from './program-dialog';

export function ProgramList() {
  const q = usePrograms();
  const [editing, setEditing] = useState<Program | 'new' | null>(null);
  return (
    <Card>
      <CardHeader
        title="Programs"
        actions={
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus className="size-4" /> New program
          </Button>
        }
      />
      {q.isLoading ? (
        <PageLoader />
      ) : !q.data?.data.length ? (
        <EmptyState icon={<Library className="size-5" />} title="No programs yet" />
      ) : (
        <Table head={['Code', 'Name', 'Status', '']}>
          {q.data.data.map((p) => (
            <tr key={p.programId}>
              <td className="px-4 py-2.5 font-mono text-[13px] font-medium">{p.code}</td>
              <td className="px-4 py-2.5">{p.name}</td>
              <td className="px-4 py-2.5">
                <Badge tone={p.status === 'COMPLETED' ? 'neutral' : 'green'}>{p.status === 'COMPLETED' ? 'Completed' : 'Active'}</Badge>
              </td>
              <td className="px-4 py-2.5 text-right">
                <Button size="sm" variant="ghost" onClick={() => setEditing(p)} aria-label={`Edit ${p.code}`}>
                  <Pencil className="size-4" />
                </Button>
              </td>
            </tr>
          ))}
        </Table>
      )}
      {editing && <ProgramDialog program={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Card>
  );
}

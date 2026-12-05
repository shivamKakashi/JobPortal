'use client';

import { useState, type ReactNode } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Modal } from '@/components/ui/dialog';
import { ErrorAlert } from '@/components/ui/alert';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { useToast } from '@/components/ui/toast';
import { errorMessage } from '@/lib/api/errors';
import type { FieldDef } from '../lib/profile-fields';
import { useCollection, useCollectionAction } from '../queries';
import type { CollectionKind, CollectionRecord } from '../types';
import { RecordForm } from './record-form';

/**
 * List + add/edit/delete for the small profile child records (education, experience,
 * projects, certifications). These do not need If-Match (PRD §6.5).
 */
export function CollectionSection<T extends CollectionRecord>({
  kind,
  title,
  description,
  noun,
  fields,
  render,
  emptyIcon,
  emptyText,
  toBody,
}: {
  kind: CollectionKind;
  title: string;
  description?: string;
  noun: string;
  fields: FieldDef[];
  render: (item: T) => ReactNode;
  emptyIcon: ReactNode;
  emptyText: string;
  toBody?: (values: Record<string, unknown>) => Record<string, unknown>;
}) {
  const list = useCollection<T>(kind);
  const action = useCollectionAction(kind);
  const [editing, setEditing] = useState<T | 'new' | null>(null);
  const [deleting, setDeleting] = useState<T | null>(null);
  const toast = useToast();

  return (
    <Card>
      <CardHeader
        title={title}
        description={description}
        actions={
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus className="size-4" /> Add {noun}
          </Button>
        }
      />
      <ErrorAlert error={list.error} className="m-5" />
      {list.isLoading ? (
        <PageLoader />
      ) : !list.data?.data.length ? (
        <EmptyState icon={emptyIcon} title={`No ${noun}s yet`}>
          {emptyText}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line">
          {list.data.data.map((item) => (
            <li key={item.id} className="group flex gap-4 px-5 py-4">
              <div className="min-w-0 flex-1">{render(item)}</div>
              <div className="flex shrink-0 items-start gap-1 opacity-70 group-hover:opacity-100">
                <button className="rounded-sm p-2 text-muted hover:bg-paper hover:text-ink" onClick={() => setEditing(item)} aria-label={`Edit ${noun}`}>
                  <Pencil className="size-4" />
                </button>
                <button className="rounded-sm p-2 text-muted hover:bg-danger-50 hover:text-danger" onClick={() => setDeleting(item)} aria-label={`Delete ${noun}`}>
                  <Trash2 className="size-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <RecordForm
          key={editing === 'new' ? 'new' : editing.id}
          title={editing === 'new' ? `Add ${noun}` : `Edit ${noun}`}
          fields={fields}
          initial={editing === 'new' ? {} : editing}
          onClose={() => setEditing(null)}
          onSubmit={async (values) => {
            const body = toBody ? toBody(values) : values;
            await action.mutateAsync(editing === 'new' ? { type: 'add', body } : { type: 'edit', id: editing.id, body });
            toast(editing === 'new' ? `${capitalize(noun)} added` : `${capitalize(noun)} updated`);
            setEditing(null);
          }}
        />
      )}

      <Modal
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={`Delete this ${noun}?`}
        footer={
          <>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={action.isPending}
              onClick={() =>
                action.mutate(
                  { type: 'delete', id: deleting!.id },
                  {
                    onSuccess: () => {
                      toast(`${capitalize(noun)} deleted`);
                      setDeleting(null);
                    },
                    onError: (err) => toast(errorMessage(err), 'error'),
                  },
                )
              }
            >
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">This cannot be undone. Applications you already sent keep their snapshot.</p>
      </Modal>
    </Card>
  );
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);


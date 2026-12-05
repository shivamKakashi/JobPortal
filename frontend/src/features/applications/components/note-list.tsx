'use client';

import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import { useSession } from '@/features/auth/components/auth-provider';
import { formatDateTime } from '@/lib/utils/format';
import { useNoteAction, useNotes, type NoteAction } from '../queries';

/** Private recruiter notes on one application. Authors can edit and delete their own. */
export function NoteList({ companyId, applicationId }: { companyId: string; applicationId: string }) {
  const q = useNotes(companyId, applicationId);
  const action = useNoteAction(companyId, applicationId);
  const { me } = useSession();
  const [body, setBody] = useState('');
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);

  const run = (a: NoteAction, then?: () => void) => action.mutate(a, { onSuccess: then });

  return (
    <Card>
      <CardHeader title="Private notes" description="Only your company’s recruiters see these." />
      <div className="space-y-3 p-5">
        <ErrorAlert error={action.error} />
        {q.data?.data.map((n) => (
          <div key={n.noteId} className="rounded-sm bg-paper p-3">
            {editing?.id === n.noteId ? (
              <div className="space-y-2">
                <Textarea rows={3} value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} />
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="outline" onClick={() => setEditing(null)}>
                    Cancel
                  </Button>
                  <Button size="sm" onClick={() => run({ type: 'edit', noteId: n.noteId, body: editing.body.trim() }, () => setEditing(null))}>
                    Save
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <p className="text-sm whitespace-pre-line">{n.body}</p>
                <div className="mt-2 flex items-center justify-between text-xs text-muted">
                  <span>
                    {n.authorName ?? 'Recruiter'} · {formatDateTime(n.createdAt)}
                  </span>
                  {n.authorUserId === me?.id && (
                    <span className="flex gap-1">
                      <button className="p-1 hover:text-ink" onClick={() => setEditing({ id: n.noteId, body: n.body })} aria-label="Edit note">
                        <Pencil className="size-3.5" />
                      </button>
                      <button className="p-1 hover:text-danger" onClick={() => run({ type: 'delete', noteId: n.noteId })} aria-label="Delete note">
                        <Trash2 className="size-3.5" />
                      </button>
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
        ))}
        <Textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Add a note…" maxLength={5000} />
        <div className="flex justify-end">
          <Button
            size="sm"
            disabled={!body.trim()}
            loading={action.isPending && action.variables?.type === 'add'}
            onClick={() => run({ type: 'add', body: body.trim() }, () => setBody(''))}
          >
            Add note
          </Button>
        </div>
      </div>
    </Card>
  );
}

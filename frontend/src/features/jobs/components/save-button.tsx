'use client';

import { useState } from 'react';
import { Bookmark, BookmarkCheck } from 'lucide-react';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils/cn';
import { useToggleSavedJob } from '../queries';

/** Bookmark toggle. Works inside a card link: it stops the click from following the link. */
export function SaveButton({ jobId, saved, className }: { jobId: string; saved: boolean; className?: string }) {
  const [on, setOn] = useState(saved);
  const toggle = useToggleSavedJob(jobId);
  const toast = useToast();
  return (
    <button
      type="button"
      disabled={toggle.isPending}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle.mutate(!on, {
          onSuccess: () => {
            setOn(!on);
            toast(on ? 'Removed from saved jobs' : 'Saved. We will remind you 48 hours before it closes.');
          },
          onError: (err) => toast(err instanceof Error ? err.message : 'Could not save', 'error'),
        });
      }}
      className={cn(
        'grid size-9 shrink-0 place-items-center rounded-sm border transition-colors',
        on ? 'border-brand bg-brand text-white' : 'border-line bg-white text-muted hover:border-ink/40 hover:text-ink',
        className,
      )}
      aria-label={on ? 'Unsave job' : 'Save job'}
      aria-pressed={on}
    >
      {on ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />}
    </button>
  );
}

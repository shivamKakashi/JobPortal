import { cn } from '@/lib/utils/cn';
import { formatDateTime, label } from '@/lib/utils/format';
import type { Stage } from '../types';
import { StageBadge } from './stage-badge';

export interface TimelineEvent {
  to: Stage;
  at: string;
  message?: string | null;
  by?: string | null;
  reason?: string | null;
}

/** Stage history, newest first. */
export function Timeline({ events }: { events: TimelineEvent[] }) {
  return (
    <ol className="relative space-y-5 border-l-2 border-line pl-6">
      {[...events].reverse().map((e, i) => (
        <li key={`${e.to}-${e.at}`} className="relative">
          <span className={cn('absolute top-1 -left-[31px] size-3', i === 0 ? 'bg-brand' : 'bg-ink/25')} />
          <div className="flex flex-wrap items-center gap-2">
            <StageBadge stage={e.to} />
            <span className="text-xs text-muted">{formatDateTime(e.at)}</span>
            {e.by && <span className="text-xs text-muted">by {e.by}</span>}
          </div>
          {e.reason && <p className="mt-1.5 text-xs text-muted">Reason: {label(e.reason)}</p>}
          {e.message && <p className="mt-1.5 rounded-sm bg-paper px-3 py-2 text-sm text-ink">“{e.message}”</p>}
        </li>
      ))}
    </ol>
  );
}

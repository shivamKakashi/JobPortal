import { cn } from '@/lib/utils/cn';
import { label } from '@/lib/utils/format';
import { FORWARD_STAGES } from '../lib/stages';
import type { Stage } from '../types';
import { StageBadge } from './stage-badge';

/** Horizontal progress through the forward stages; terminal exits shown at the end. */
export function StageTrack({ stage }: { stage: Stage }) {
  const exited = stage === 'REJECTED' || stage === 'WITHDRAWN';
  const reached = exited ? -1 : FORWARD_STAGES.indexOf(stage);
  return (
    <div>
      <div className="flex items-center">
        {FORWARD_STAGES.map((s, i) => (
          <div key={s} className="flex flex-1 items-center last:flex-none">
            <span
              className={cn(
                'grid size-6 shrink-0 place-items-center text-[10px] font-bold',
                i <= reached ? 'bg-brand text-white' : 'border-2 border-line bg-white text-muted',
                i === reached && 'ring-4 ring-brand/15',
              )}
            >
              {i + 1}
            </span>
            {i < FORWARD_STAGES.length - 1 && <span className={cn('h-0.5 flex-1', i < reached ? 'bg-brand' : 'bg-line')} />}
          </div>
        ))}
      </div>
      <div className="mt-2 hidden grid-cols-6 text-[11px] text-muted sm:grid">
        {FORWARD_STAGES.map((s, i) => (
          <span key={s} className={cn(i === 0 ? 'text-left' : i === FORWARD_STAGES.length - 1 ? 'text-right' : 'text-center', i <= reached && 'font-medium text-ink')}>
            {label(s)}
          </span>
        ))}
      </div>
      {exited && (
        <div className="mt-3">
          <StageBadge stage={stage} />
        </div>
      )}
    </div>
  );
}

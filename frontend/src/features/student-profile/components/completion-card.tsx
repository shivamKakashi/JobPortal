'use client';

import Link from 'next/link';
import { Check, ChevronRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { CompletionDial, ProgressBar } from '@/components/ui/progress';
import { routes } from '@/config/routes';
import { cn } from '@/lib/utils/cn';
import { COMPLETION_LABEL, SECTION_NAME, SECTION_TAB, nextGoal, type ProfileTab } from '../lib/completion';
import type { Completion } from '../types';

/** The weighted score (PRD §4) with what each threshold unlocks and what is still missing. */
export function CompletionCard({ completion, compact, onSection }: { completion: Completion; compact?: boolean; onSection?: (tab: ProfileTab) => void }) {
  const { percentage, label, thresholds, sections } = completion;
  const tag = COMPLETION_LABEL[label];

  return (
    <Card accent className="p-5">
      <div className="flex items-center gap-5">
        <CompletionDial value={percentage} size={compact ? 88 : 104} />
        <div className="min-w-0">
          <div className="text-xs font-medium tracking-wide text-muted uppercase">Profile score</div>
          <div className="mt-1">
            <Badge tone={tag.tone}>{tag.text}</Badge>
          </div>
          <p className="mt-2 text-[13px] text-muted">{nextGoal(percentage, thresholds)}</p>
        </div>
      </div>
      <div className="mt-5">
        <ProgressBar value={percentage} threshold={[thresholds.apply, thresholds.talentSearch]} />
        <div className="mt-1.5 flex justify-between text-[11px] text-muted">
          <span>0</span>
          <span>Apply {thresholds.apply}%</span>
          <span>Talent search {thresholds.talentSearch}%</span>
          <span>100</span>
        </div>
      </div>
      <ul className="mt-5 divide-y divide-line border-t border-line">
        {sections.map((s) => {
          const content = (
            <>
              <span className={cn('grid size-5 shrink-0 place-items-center', s.complete ? 'bg-brand text-white' : 'border-2 border-line')}>
                {s.complete && <Check className="size-3" strokeWidth={3} />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink">{SECTION_NAME[s.key]}</span>
                {!s.complete && s.missing?.length ? <span className="block truncate text-xs text-muted">{s.missing.join(' · ')}</span> : null}
              </span>
              <span className="text-xs text-muted tabular-nums">
                {s.earned}/{s.weight}
              </span>
              {!s.complete && <ChevronRight className="size-4 text-muted" />}
            </>
          );
          const cls = 'flex w-full items-center gap-3 py-2.5 text-left';
          if (s.complete) return <li key={s.key} className={cls}>{content}</li>;
          return (
            <li key={s.key}>
              {onSection ? (
                <button className={cn(cls, 'hover:bg-paper')} onClick={() => onSection(SECTION_TAB[s.key])}>
                  {content}
                </button>
              ) : (
                <Link href={routes.student.profileTab(SECTION_TAB[s.key])} className={cn(cls, 'hover:bg-paper')}>
                  {content}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

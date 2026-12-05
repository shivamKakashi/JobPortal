import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

export type Tone = 'neutral' | 'blue' | 'green' | 'amber' | 'red' | 'dark';

const TONE: Record<Tone, string> = {
  neutral: 'bg-paper text-muted',
  blue: 'bg-brand-50 text-brand',
  green: 'bg-success-50 text-success',
  amber: 'bg-warning-50 text-warning',
  red: 'bg-danger-50 text-danger',
  dark: 'bg-navy text-white',
};

export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-sm px-2.5 py-1 text-xs font-medium whitespace-nowrap', TONE[tone], className)}>
      {children}
    </span>
  );
}

import type { ReactNode } from 'react';
import { Card } from './card';

/** One number with its label, for overview pages. */
export function Stat({ label, value, hint, accent }: { label: ReactNode; value: ReactNode; hint?: ReactNode; accent?: boolean }) {
  return (
    <Card accent={accent} className="px-5 py-4">
      <div className="text-sm text-muted">{label}</div>
      <div className="mt-1.5 text-3xl font-semibold text-ink tabular-nums">{value}</div>
      {hint && <div className="mt-2 text-xs text-success">{hint}</div>}
    </Card>
  );
}

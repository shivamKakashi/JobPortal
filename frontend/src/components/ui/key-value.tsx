import type { ReactNode } from 'react';

/** Two-column list of label/value pairs. */
export function KeyValue({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      {items.map(([k, v], i) => (
        <div key={i}>
          <dt className="text-xs text-muted">{k}</dt>
          <dd className="mt-0.5 text-ink">{v ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

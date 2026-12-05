'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

/**
 * Header row plus `<tr>` children (Figma: Table). From md up it is a table with a sentence-case
 * header. Below md each row becomes a bordered record card, and each cell shows its column name
 * (Figma mobile "record" layout). The labels come from `head`, so callers don't change.
 */
export function Table({ head, children, className }: { head: ReactNode[]; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLTableElement>(null);
  const labels = head.map((h) => (typeof h === 'string' || typeof h === 'number' ? String(h) : ''));
  const key = labels.join('|');

  useLayoutEffect(() => {
    const table = ref.current;
    if (!table) return;
    const apply = () => {
      for (const row of Array.from(table.tBodies[0]?.rows ?? [])) {
        Array.from(row.cells).forEach((cell, i) => {
          const label = cell.colSpan > 1 ? '' : (labels[i] ?? '');
          if (cell.dataset.label !== label) cell.dataset.label = label;
        });
      }
    };
    apply();
    const mo = new MutationObserver(apply);
    mo.observe(table, { childList: true, subtree: true });
    return () => mo.disconnect();
    // `key` stands in for `labels`, which is a new array on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return (
    <div className={cn('hi-table md:overflow-x-auto', className)}>
      <table ref={ref} className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-line bg-paper text-[13px] text-muted">
            {head.map((h, i) => (
              <th key={i} className="px-4 py-3 font-medium whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

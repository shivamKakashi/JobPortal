import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

/** White surface. `accent` adds the blue corner triangle from the logo. */
export function Card({ className, children, accent }: { className?: string; children: ReactNode; accent?: boolean }) {
  return <div className={cn('rounded-lg border border-line bg-white', accent && 'border-brand-100 bg-brand-50/40', className)}>{children}</div>;
}

export function CardHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-3">
      <div className="min-w-0">
        <h2 className="text-lg font-semibold text-ink">{title}</h2>
        {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

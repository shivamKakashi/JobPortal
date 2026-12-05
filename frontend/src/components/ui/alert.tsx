import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import { errorMessage } from '@/lib/api/errors';
import { cn } from '@/lib/utils/cn';

const ALERT: Record<'info' | 'success' | 'warning' | 'error', { cls: string; Icon: typeof Info }> = {
  info: { cls: 'bg-brand-50 text-brand', Icon: Info },
  success: { cls: 'bg-success-50 text-success', Icon: CheckCircle2 },
  warning: { cls: 'bg-warning-50 text-warning', Icon: AlertTriangle },
  error: { cls: 'bg-danger-50 text-danger', Icon: XCircle },
};

export function Alert({ tone = 'info', title, children, className }: { tone?: keyof typeof ALERT; title?: ReactNode; children?: ReactNode; className?: string }) {
  const { cls, Icon } = ALERT[tone];
  return (
    <div className={cn('flex gap-3 rounded-md px-4 py-3 text-sm', cls, className)} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0">
        {title && <div className="font-semibold">{title}</div>}
        {children && <div className={cn(!!title && 'mt-0.5', 'text-ink/80')}>{children}</div>}
      </div>
    </div>
  );
}

/** Renders nothing until there is an error, then explains it in words (see lib/api/errors.ts). */
export function ErrorAlert({ error, className }: { error: unknown; className?: string }) {
  if (!error) return null;
  return (
    <Alert tone="error" className={className}>
      {errorMessage(error)}
    </Alert>
  );
}

import type { InputHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

export function Checkbox({ label, description, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; description?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 text-sm">
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 rounded-sm accent-brand" {...rest} />
      <span>
        <span className="text-ink">{label}</span>
        {description && <span className="block text-xs text-muted">{description}</span>}
      </span>
    </label>
  );
}

/** On/off switch. */
export function Toggle({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50',
        checked ? 'bg-brand' : 'bg-line',
      )}
    >
      <span className={cn('inline-block size-4.5 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-[22px]' : 'translate-x-[3px]')} />
    </button>
  );
}

/**
 * One choice from a short list (Figma: Radio). Each option is a soft-blue tile with its own
 * explanation, as on the Invite recruiter screen.
 */
export function RadioGroup<T extends string>({
  name,
  value,
  onChange,
  options,
  disabled,
}: {
  name: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; description?: ReactNode }[];
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" className="space-y-3">
      {options.map((o) => (
        <div key={o.value}>
          <label
            className={cn(
              'inline-flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium transition-colors',
              value === o.value ? 'bg-brand-50 text-brand' : 'bg-paper text-ink hover:bg-brand-50/60',
              disabled && 'cursor-not-allowed opacity-60',
            )}
          >
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} disabled={disabled} className="size-4 accent-brand" />
            {o.label}
          </label>
          {o.description && <p className="mt-1.5 text-sm text-muted">{o.description}</p>}
        </div>
      ))}
    </div>
  );
}

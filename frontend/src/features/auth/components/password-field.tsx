'use client';

import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Field, Input } from '@/components/ui/input';
import { cn } from '@/lib/utils/cn';

/** Password input with show/hide and, for new passwords, the length rule. */
export function PasswordField({
  label = 'Password',
  value,
  onChange,
  autoComplete = 'current-password',
  hint,
  error,
  showRules,
}: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete?: string;
  hint?: string;
  error?: string;
  showRules?: boolean;
}) {
  const [show, setShow] = useState(false);
  const longEnough = value.length >= 12;
  return (
    <Field label={label} error={error} hint={showRules ? undefined : hint} required>
      <div className="relative">
        <Input
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          className="pr-10"
          required
          minLength={showRules ? 12 : undefined}
          maxLength={128}
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted hover:text-ink"
          aria-label={show ? 'Hide password' : 'Show password'}
        >
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      {showRules && (
        <span className={cn('mt-1.5 flex items-center gap-1.5 text-xs', longEnough ? 'text-success' : 'text-muted')}>
          <span className={cn('size-1.5', longEnough ? 'bg-success' : 'bg-line')} />
          At least 12 characters. Passwords found in known data breaches are refused.
        </span>
      )}
    </Field>
  );
}

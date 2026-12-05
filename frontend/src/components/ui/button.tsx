import Link from 'next/link';
import type { ButtonHTMLAttributes } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils/cn';

/** Figma Button kinds: Primary = primary, Secondary = outline, Quiet = ghost, Danger = danger. */
type Variant = 'primary' | 'dark' | 'outline' | 'ghost' | 'danger' | 'link' | 'light' | 'inverse';
type Size = 'sm' | 'md' | 'lg';

const VARIANT: Record<Variant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-600 active:bg-brand-700 disabled:bg-line disabled:text-muted',
  dark: 'bg-navy text-white hover:bg-ink-3 disabled:bg-line disabled:text-muted',
  outline: 'border border-line bg-white text-ink hover:border-brand/40 hover:bg-paper disabled:bg-line disabled:text-muted',
  ghost: 'text-brand hover:bg-brand-50 disabled:text-muted',
  danger: 'bg-danger text-white hover:bg-danger/90 disabled:bg-line disabled:text-muted',
  link: 'text-brand hover:underline underline-offset-4 px-0! h-auto!',
  // For charcoal and blue backgrounds.
  light: 'bg-white text-ink hover:bg-paper',
  inverse: 'border border-white/30 text-white hover:border-white hover:bg-white/5',
};
const SIZE: Record<Size, string> = {
  sm: 'h-9 px-3 text-[13px] gap-1.5',
  md: 'h-11 px-5 text-sm gap-2',
  lg: 'h-12 px-6 text-[15px] gap-2',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  /** Shows a spinner and blocks a double submit. */
  loading?: boolean;
  /** Renders a link styled as a button. */
  href?: string;
}

export function Button({ variant = 'primary', size = 'md', loading, href, className, children, disabled, ...rest }: ButtonProps) {
  const cls = cn(
    'inline-flex items-center justify-center rounded-md font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed',
    VARIANT[variant],
    SIZE[size],
    className,
  );
  if (href) {
    return (
      <Link href={href} className={cls}>
        {children}
      </Link>
    );
  }
  return (
    <button className={cls} disabled={disabled || loading} {...rest}>
      {loading && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

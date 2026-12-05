import Link from 'next/link';
import { cn } from '@/lib/utils/cn';

/** Square "Hi" mark (Figma: tablet rail and mobile top bar). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn('grid size-9 shrink-0 place-items-center rounded-md bg-brand text-sm font-bold text-white', className)}>
      Hi
    </span>
  );
}

/** "HiLabs" wordmark with an optional caption, e.g. "Careers / Student" (Figma sidebar header). */
export function Logo({ caption = 'Careers', href = '/', inverted = false, size = 'md' }: { caption?: string; href?: string | null; inverted?: boolean; size?: 'md' | 'lg' }) {
  const body = (
    <span className="inline-flex flex-col leading-none">
      <span className={cn('font-bold tracking-tight', size === 'lg' ? 'text-3xl' : 'text-2xl', inverted ? 'text-white' : 'text-brand')}>HiLabs</span>
      {caption && <span className={cn('mt-1.5 text-[11px] font-semibold tracking-[0.12em] uppercase', inverted ? 'text-white/60' : 'text-muted')}>{caption}</span>}
    </span>
  );
  return href ? (
    <Link href={href} className="inline-flex shrink-0" aria-label="HiLabs Careers home">
      {body}
    </Link>
  ) : (
    body
  );
}

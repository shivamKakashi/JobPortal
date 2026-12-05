import { cn } from '@/lib/utils/cn';
import { initials } from '@/lib/utils/format';

/** Initials on charcoal. For a photo, use FileAvatar from features/files. */
export function Avatar({ name, size = 'md', className }: { name?: string | null; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const s = { sm: 'size-8 text-xs', md: 'size-10 text-sm', lg: 'size-16 text-xl' }[size];
  return (
    <span aria-hidden className={cn('grid shrink-0 place-items-center rounded-full bg-brand-50 font-semibold text-brand', s, className)}>
      {initials(name)}
    </span>
  );
}

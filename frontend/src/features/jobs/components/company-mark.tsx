import { cn } from '@/lib/utils/cn';

/** Company initials on charcoal; the blue corner marks a verified domain. */
export function CompanyMark({ name, verified, size = 'md' }: { name: string; verified?: boolean; size?: 'md' | 'lg' }) {
  return (
    <span
      className={cn(
        'relative grid shrink-0 place-items-center rounded-sm bg-navy font-bold text-white',
        size === 'lg' ? 'size-14 text-lg' : 'size-11 text-sm',
      )}
      title={verified ? 'Verified company domain' : undefined}
    >
      {name
        .replace(/^TEST\s+/i, '')
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0])
        .join('')
        .toUpperCase()}
      {verified && <span className="absolute top-0 right-0 size-2.5 bg-brand rounded-full ring-2 ring-white" />}
    </span>
  );
}

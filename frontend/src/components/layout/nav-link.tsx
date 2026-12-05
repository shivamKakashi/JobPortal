'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { NavItem } from '@/config/navigation';
import { cn } from '@/lib/utils/cn';

/** Whether a menu item matches the current page. */
export function useIsActive() {
  const pathname = usePathname();
  return (item: NavItem) => {
    const base = item.match ?? item.href;
    return item.exact ? pathname === base : pathname === base || pathname.startsWith(`${base}/`);
  };
}

/**
 * One sidebar entry (Figma: Nav item). The selected item has a soft-blue fill and blue text.
 * `compact` is the 72px tablet rail: icon only, label as tooltip.
 */
export function NavLink({ item, active, compact }: { item: NavItem; active: boolean; compact?: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      title={compact ? item.label : undefined}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex items-center rounded-md text-sm font-medium transition-colors',
        compact ? 'size-11 justify-center' : 'gap-3 px-3 py-2.5',
        active ? 'bg-brand-50 text-brand' : 'text-ink hover:bg-paper',
      )}
    >
      <Icon className="size-[18px] shrink-0" />
      {compact ? <span className="sr-only">{item.label}</span> : item.label}
    </Link>
  );
}

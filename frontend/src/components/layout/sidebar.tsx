'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight, LogOut, Settings } from 'lucide-react';
import type { NavItem } from '@/config/navigation';
import { env } from '@/config/env';
import { routes } from '@/config/routes';
import { cn } from '@/lib/utils/cn';
import { Logo, LogoMark } from './logo';
import { NavLink, useIsActive } from './nav-link';

interface SidebarProps {
  items: NavItem[];
  homeHref: string;
  caption: string;
  guidance: string;
  onSignOut: () => void;
  /** Company switcher, shown under the wordmark. */
  header?: ReactNode;
}

/**
 * White 240px sidebar (Figma desktop shell): the HiLabs wordmark and role caption, the role's
 * menu, a guidance card, then Account settings and Sign out.
 */
export function Sidebar({ items, homeHref, caption, guidance, onSignOut, header }: SidebarProps) {
  const isActive = useIsActive();
  const settingsActive = isActive({ label: '', href: routes.settings, icon: Settings });
  return (
    <nav className="flex h-full flex-col border-r border-line bg-white">
      <div className="px-6 pt-7 pb-6">
        <Logo href={homeHref} caption={`Careers / ${caption}`} />
      </div>
      {header}
      <div className="flex-1 space-y-1 overflow-y-auto px-4">
        {items.map((item) => (
          <NavLink key={item.href} item={item} active={isActive(item)} />
        ))}
      </div>
      <div className="space-y-1 px-4 pt-4 pb-5">
        <div className="mb-3 rounded-lg bg-paper px-4 py-4">
          <div className="text-sm font-semibold text-ink">A little guidance?</div>
          <p className="mt-1 text-[13px] leading-snug text-muted">{guidance}</p>
          {env.supportEmail && (
            <a href={`mailto:${env.supportEmail}`} className="mt-2 inline-flex items-center gap-1 text-[13px] font-semibold text-brand hover:underline">
              Contact HiLabs <ArrowRight className="size-3.5" />
            </a>
          )}
        </div>
        <Link
          href={routes.settings}
          className={cn('flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium', settingsActive ? 'bg-brand-50 text-brand' : 'text-muted hover:bg-paper hover:text-ink')}
        >
          <Settings className="size-[18px]" /> Account settings
        </Link>
        <button onClick={onSignOut} className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium text-muted hover:bg-paper hover:text-ink">
          <LogOut className="size-[18px]" /> Sign out
        </button>
      </div>
    </nav>
  );
}

/** 72px icon rail for tablets (Figma tablet shell). */
export function SidebarRail({ items, homeHref, onSignOut }: Pick<SidebarProps, 'items' | 'homeHref' | 'onSignOut'>) {
  const isActive = useIsActive();
  return (
    <nav className="flex h-full flex-col items-center border-r border-line bg-white py-5">
      <Link href={homeHref} aria-label="HiLabs Careers home" className="mb-6">
        <LogoMark />
      </Link>
      <div className="flex flex-1 flex-col items-center gap-1 overflow-y-auto">
        {items.map((item) => (
          <NavLink key={item.href} item={item} active={isActive(item)} compact />
        ))}
      </div>
      <div className="flex flex-col items-center gap-1 pt-3">
        <NavLink item={{ label: 'Account settings', href: routes.settings, icon: Settings }} active={isActive({ label: '', href: routes.settings, icon: Settings })} compact />
        <button onClick={onSignOut} title="Sign out" className="grid size-11 place-items-center rounded-md text-muted hover:bg-paper hover:text-ink">
          <LogOut className="size-[18px]" />
          <span className="sr-only">Sign out</span>
        </button>
      </div>
    </nav>
  );
}

/** Mobile bottom navigation: the role's first four menu items (Figma mobile shell). */
export function BottomNav({ items }: { items: NavItem[] }) {
  const isActive = useIsActive();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
      {items.slice(0, 4).map((item) => {
        const Icon = item.icon;
        const active = isActive(item);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cn('flex flex-col items-center gap-1 px-1 py-2 text-[11px] font-medium', active ? 'text-brand' : 'text-muted')}
          >
            <Icon className="size-5" />
            <span className="truncate">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

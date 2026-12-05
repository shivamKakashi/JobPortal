'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Menu, Search, X } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { navigationFor, searchHrefFor, shellCaption, shellGuidance, shellRoleFor, workspaceLabel } from '@/config/navigation';
import { routes } from '@/config/routes';
import { useSession } from '@/features/auth/components/auth-provider';
import { homeFor } from '@/features/auth/home-route';
import { useCurrentCompanyId } from '@/features/auth/use-current-company';
import { useIsActive } from './nav-link';
import { BottomNav, Sidebar, SidebarRail } from './sidebar';

/**
 * Signed-in frame, as Figma draws it:
 * - desktop (lg+): white 240px sidebar, and a header with breadcrumb, search, bell and account;
 * - tablet (md–lg): 72px icon rail;
 * - mobile: top bar (menu, "HiLabs Careers", bell), bottom navigation, and the full sidebar as a drawer.
 * Feature parts come from app/(app)/layout.tsx: `sidebarHeader` (company switcher), `bell` and `account`.
 */
export function AppShell({ sidebarHeader, bell, account, children }: { sidebarHeader?: ReactNode; bell?: ReactNode; account?: ReactNode; children: ReactNode }) {
  const { me, idleWarning, logout } = useSession();
  const companyId = useCurrentCompanyId();
  const pathname = usePathname();
  const isActive = useIsActive();
  // The mobile menu belongs to the page it was opened on, so navigating closes it.
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const menuOpen = menuPath === pathname;
  const setMenuOpen = (open: boolean) => setMenuPath(open ? pathname : null);

  if (!me) return null;
  const role = shellRoleFor(me, companyId);
  const items = navigationFor(me, companyId);
  const home = homeFor(me);
  const companyName = me.memberships?.find((m) => m.companyId === companyId)?.companyName;
  const current =
    items.find(isActive)?.label ?? (pathname === routes.settings ? 'Account settings' : pathname === routes.notifications ? 'Notifications' : undefined);
  const searchHref = searchHrefFor(me, companyId);
  const signOut = () => void logout();
  const sidebar = (
    <Sidebar items={items} homeHref={home} caption={shellCaption[role]} guidance={shellGuidance[role]} onSignOut={signOut} header={sidebarHeader} />
  );

  return (
    <div className="min-h-screen bg-paper">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 lg:block">{sidebar}</aside>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[72px] md:block lg:hidden">
        <SidebarRail items={items} homeHref={home} onSignOut={signOut} />
      </aside>
      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-navy/50" onClick={() => setMenuOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 shadow-2xl">{sidebar}</aside>
        </div>
      )}

      <div className="pb-20 md:pb-0 md:pl-[72px] lg:pl-60">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-line bg-white px-4 sm:px-6 lg:px-8">
          <button className="rounded-md p-2 text-ink hover:bg-paper md:hidden" onClick={() => setMenuOpen(!menuOpen)} aria-label="Open menu">
            {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
          <Link href={home} className="text-base font-bold text-ink md:hidden">
            HiLabs Careers
          </Link>
          <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-2 text-sm md:flex">
            <span className="truncate text-muted">{workspaceLabel(me, companyName)}</span>
            {current && (
              <>
                <span className="text-muted">/</span>
                <span className="truncate font-semibold text-ink">{current}</span>
              </>
            )}
          </nav>
          <div className="flex-1" />
          {searchHref && (
            <Link href={searchHref} className="hidden rounded-md p-2 text-ink hover:bg-paper md:block" aria-label="Search">
              <Search className="size-5" />
            </Link>
          )}
          {bell}
          <div className="hidden md:block">{account}</div>
        </header>

        {idleWarning && (
          <div className="px-4 pt-4 sm:px-6 lg:px-8">
            <Alert tone="warning" title="Still there?">
              You have been inactive for 15 minutes. For your security you will be signed out at 30 minutes. Move the mouse or press a key to stay signed in.
            </Alert>
          </div>
        )}

        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
      <BottomNav items={items} />
    </div>
  );
}

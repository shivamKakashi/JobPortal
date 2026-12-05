import type { ReactNode } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { UserMenu } from '@/features/account/components/user-menu';
import { RoleGate } from '@/features/auth/components/role-gate';
import { CompanySwitcher } from '@/features/companies/components/company-switcher';
import { NotificationBell } from '@/features/notifications/components/notification-bell';

/** Signed-in pages: any role may enter; each section below narrows it. */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <RoleGate>
      <AppShell sidebarHeader={<CompanySwitcher />} bell={<NotificationBell />} account={<UserMenu />}>
        {children}
      </AppShell>
    </RoleGate>
  );
}

'use client';

import Link from 'next/link';
import { Bell } from 'lucide-react';
import { routes } from '@/config/routes';
import { useUnreadCount } from '../queries';

/** Top-bar bell with the unread count. Passed into AppShell's `actions`. */
export function NotificationBell() {
  const { data } = useUnreadCount();
  const count = data?.data.count ?? 0;
  return (
    <Link href={routes.notifications} className="relative rounded-md p-2 text-ink hover:bg-paper" aria-label={`Notifications (${count} unread)`}>
      <Bell className="size-5" />
      {count > 0 && (
        <span className="absolute top-1 right-1 grid h-4 min-w-4 place-items-center rounded-full bg-brand px-1 text-[10px] font-bold text-white">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Link>
  );
}

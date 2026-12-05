'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { LoadMore } from '@/components/ui/load-more';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { Tabs } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils/cn';
import { timeAgo } from '@/lib/utils/format';
import { useMarkAllRead, useMarkRead, useNotifications } from '../queries';
import type { Notification } from '../types';

/** /notifications: the inbox. Opening one marks it read and follows its link. */
export function NotificationsScreen() {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const list = useNotifications({ unreadOnly: filter === 'unread' ? 'true' : undefined, limit: 20 });
  const markRead = useMarkRead();
  const markAllRead = useMarkAllRead();
  const router = useRouter();
  const toast = useToast();

  function open(n: Notification) {
    if (!n.read) markRead.mutate(n.id);
    if (n.data?.link) router.push(n.data.link);
  }

  return (
    <>
      <PageHeader
        eyebrow="Inbox"
        title="Notifications"
        description="Everything that happened on your account. Email copies follow your preferences in Account settings."
        actions={
          <Button
            variant="outline"
            loading={markAllRead.isPending}
            onClick={() => markAllRead.mutate(undefined, { onSuccess: (r) => toast(r.updated ? `Marked ${r.updated} as read` : 'Nothing unread') })}
          >
            <CheckCheck className="size-4" /> Mark all read
          </Button>
        }
      />
      <Tabs
        tabs={[
          { value: 'all', label: 'All' },
          { value: 'unread', label: 'Unread' },
        ]}
        value={filter}
        onChange={setFilter}
      />
      <ErrorAlert error={list.error ?? markAllRead.error} />
      <Card>
        {list.isLoading ? (
          <PageLoader />
        ) : list.items.length === 0 ? (
          <EmptyState icon={<Bell className="size-5" />} title={filter === 'unread' ? 'You are all caught up' : 'No notifications yet'} />
        ) : (
          <ul className="divide-y divide-line">
            {list.items.map((n) => (
              <li key={n.id}>
                <button onClick={() => open(n)} className={cn('flex w-full gap-4 px-5 py-4 text-left hover:bg-paper/70', !n.read && 'bg-brand-50/50')}>
                  <span className={cn('mt-1.5 size-2 shrink-0', n.read ? 'bg-transparent' : 'bg-brand')} />
                  <span className="min-w-0 flex-1">
                    <span className={cn('block text-sm', n.read ? 'text-ink' : 'font-semibold text-ink')}>{n.title}</span>
                    {n.body && <span className="mt-0.5 block text-[13px] text-muted">{n.body}</span>}
                  </span>
                  <span className="shrink-0 text-xs text-muted">{timeAgo(n.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <LoadMore hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()} />
    </>
  );
}

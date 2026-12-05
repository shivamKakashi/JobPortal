'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSignedIn } from '@/features/auth/components/auth-provider';
import { usePagedQuery } from '@/lib/query/paged';
import { notificationsApi } from './api';
import type { NotificationQuery } from './types';

/** Keyed under ['notifications', …]; reading one refreshes the list and the bell's count. */
export const notificationKeys = {
  all: ['notifications'] as const,
  list: (filters: NotificationQuery) => ['notifications', 'list', filters] as const,
  unreadCount: ['notifications', 'unread-count'] as const,
  preferences: ['notifications', 'preferences'] as const,
};

/** GET /notifications, cursor-paged. */
export function useNotifications(filters: NotificationQuery) {
  return usePagedQuery(notificationKeys.list(filters), (cursor) => notificationsApi.list({ ...filters, cursor }), { enabled: useSignedIn() });
}

/** GET /notifications/unread-count, polled every minute for the bell. */
export function useUnreadCount() {
  return useQuery({ queryKey: notificationKeys.unreadCount, queryFn: () => notificationsApi.unreadCount(), enabled: useSignedIn(), refetchInterval: 60_000 });
}

/** POST /notifications/{id}/read */
export function useMarkRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (notificationId: string) => notificationsApi.markRead(notificationId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

/** POST /notifications/read-all. Resolves to how many were marked. */
export function useMarkAllRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => notificationsApi.markAllRead().then((r) => r.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

/** GET /notifications/preferences */
export function useNotificationPreferences() {
  return useQuery({ queryKey: notificationKeys.preferences, queryFn: () => notificationsApi.preferences(), enabled: useSignedIn() });
}

/** PUT /notifications/preferences for one notification type. */
export function useSetEmailPreference() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ type, emailEnabled }: { type: string; emailEnabled: boolean }) => notificationsApi.setEmailPreference(type, emailEnabled),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notificationKeys.preferences }),
  });
}

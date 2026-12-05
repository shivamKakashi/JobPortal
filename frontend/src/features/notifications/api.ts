import { api } from '@/lib/api/client';
import type { Notification, NotificationPreferences, NotificationQuery } from './types';

/** In-app notifications and email preferences (PRD §8.13). */
export const notificationsApi = {
  list: (query: NotificationQuery & { cursor?: string }) => api.get<Notification[]>('/notifications', { query: { ...query } }),
  unreadCount: () => api.get<{ count: number }>('/notifications/unread-count'),
  markRead: (notificationId: string) => api.post(`/notifications/${notificationId}/read`),
  markAllRead: () => api.post<{ updated: number }>('/notifications/read-all'),
  preferences: () => api.get<NotificationPreferences>('/notifications/preferences'),
  setEmailPreference: (type: string, emailEnabled: boolean) => api.put('/notifications/preferences', { preferences: [{ type, emailEnabled }] }),
};

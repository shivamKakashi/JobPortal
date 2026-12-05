export interface Notification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  data: { link?: string } & Record<string, unknown>;
  read: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationQuery {
  unreadOnly?: 'true';
  limit?: number;
}

export interface NotificationPreferences {
  inAppAlwaysOn: boolean;
  securityEmailAlwaysOn: boolean;
  preferences: { type: string; description: string; emailEnabled: boolean }[];
}

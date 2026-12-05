import { api } from '@/lib/api/client';
import type { ApiToken, ConnectedApp, NewApiToken, OAuthRequestInfo, SessionInfo } from './types';

/** The signed-in user's own account: password, sessions, MCP tokens, connected apps, OAuth consent. */
export const accountApi = {
  changePassword: (currentPassword: string, newPassword: string) => api.post('/auth/password/change', { currentPassword, newPassword }),

  sessions: () => api.get<SessionInfo[]>('/auth/sessions'),
  endSession: (sessionId: string) => api.delete(`/auth/sessions/${sessionId}`),

  apiTokens: () => api.get<ApiToken[]>('/auth/api-tokens'),
  createApiToken: (body: NewApiToken) => api.post<ApiToken & { token: string }>('/auth/api-tokens', body),
  revokeApiToken: (tokenId: string) => api.delete(`/auth/api-tokens/${tokenId}`),

  connectedApps: () => api.get<ConnectedApp[]>('/auth/connected-apps'),
  disconnectApp: (grantId: string) => api.delete(`/auth/connected-apps/${grantId}`),

  oauthRequest: (requestId: string) => api.get<OAuthRequestInfo>(`/oauth/requests/${requestId}`),
  decideOAuthRequest: (requestId: string, body: { approve: boolean; allowWrites: boolean }) =>
    api.post<{ redirectUrl: string }>(`/oauth/requests/${requestId}/decision`, body),
};

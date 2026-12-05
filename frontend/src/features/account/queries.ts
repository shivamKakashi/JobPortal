'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSignedIn } from '@/features/auth/components/auth-provider';
import { accountApi } from './api';
import type { NewApiToken } from './types';

export const accountKeys = {
  sessions: ['account', 'sessions'] as const,
  apiTokens: ['account', 'api-tokens'] as const,
  connectedApps: ['account', 'connected-apps'] as const,
  oauthRequest: (requestId: string) => ['account', 'oauth-request', requestId] as const,
};

/** POST /auth/password/change. Other sessions end, so the session list refreshes. */
export function useChangePassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ currentPassword, newPassword }: { currentPassword: string; newPassword: string }) => accountApi.changePassword(currentPassword, newPassword),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: accountKeys.sessions }),
  });
}

export function useSessions() {
  return useQuery({ queryKey: accountKeys.sessions, queryFn: () => accountApi.sessions(), enabled: useSignedIn() });
}

export function useEndSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) => accountApi.endSession(sessionId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: accountKeys.sessions }),
  });
}

/** GET /auth/api-tokens. 404 while the mcp_access feature is off, so no retries. */
export function useApiTokens() {
  return useQuery({ queryKey: accountKeys.apiTokens, queryFn: () => accountApi.apiTokens(), enabled: useSignedIn(), retry: false });
}

/** POST /auth/api-tokens. Resolves to the token, including the secret shown once. */
export function useCreateApiToken() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: NewApiToken) => accountApi.createApiToken(body).then((r) => r.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: accountKeys.apiTokens }),
  });
}

export function useRevokeApiToken() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (tokenId: string) => accountApi.revokeApiToken(tokenId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: accountKeys.apiTokens }),
  });
}

export function useConnectedApps() {
  return useQuery({ queryKey: accountKeys.connectedApps, queryFn: () => accountApi.connectedApps(), enabled: useSignedIn(), retry: false });
}

export function useDisconnectApp() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (grantId: string) => accountApi.disconnectApp(grantId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: accountKeys.connectedApps }),
  });
}

/** GET /oauth/requests/{id}. Requests expire after 10 minutes and answer once, so no retries. */
export function useOAuthRequest(requestId: string) {
  return useQuery({ queryKey: accountKeys.oauthRequest(requestId), queryFn: () => accountApi.oauthRequest(requestId), enabled: useSignedIn(), retry: false });
}

/** POST /oauth/requests/{id}/decision. Resolves to the URL to send the browser back to. */
export function useDecideOAuthRequest(requestId: string) {
  return useMutation({
    mutationFn: (body: { approve: boolean; allowWrites: boolean }) => accountApi.decideOAuthRequest(requestId, body).then((r) => r.data.redirectUrl),
  });
}

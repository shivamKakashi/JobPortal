'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { authApi } from './api';
import { useSession } from './components/auth-provider';
import type { AcceptHrInvitationRequest, CompanyRegistrationRequest, CompleteRegistrationRequest, LoginRequest } from './types';

/**
 * The session itself (token + current user) stays in AuthProvider, not in the cache.
 * These keys are only for the public link checks.
 */
export const authKeys = {
  all: ['auth'] as const,
  registration: (token: string) => ['auth', 'registration', token] as const,
  activation: (token: string) => ['auth', 'activation', token] as const,
  hrInvitation: (token: string) => ['auth', 'hr-invitation', token] as const,
  companyRegistration: (token: string) => ['auth', 'company-registration', token] as const,
};

/** A link check is answered once: an expired link stays expired. */
const linkQuery = { retry: false, staleTime: Infinity } as const;

/** POST /auth/login. On success AuthProvider flips to "signed-in" and returns the user. */
export function useSignIn() {
  const { login } = useSession();
  return useMutation({
    mutationKey: ['auth', 'login'],
    mutationFn: ({ email, password }: LoginRequest) => login(email, password),
  });
}

/** POST /student-registrations: emails a sign-up link. */
export function useStartRegistration() {
  return useMutation({ mutationFn: (email: string) => authApi.startRegistration(email).then((r) => r.data) });
}

/** GET /student-registrations/{token} */
export function useRegistrationLink(token: string) {
  return useQuery({
    queryKey: authKeys.registration(token),
    queryFn: () => authApi.registrationLink(token).then((r) => r.data),
    enabled: !!token,
    ...linkQuery,
  });
}

/** POST /student-registrations/complete, then signs in. */
export function useCompleteRegistration() {
  const { signIn } = useSession();
  return useMutation({
    mutationFn: async (body: CompleteRegistrationRequest) => signIn((await authApi.completeRegistration(body)).data),
  });
}

/** POST /auth/email-verification/confirm */
export function useConfirmEmail() {
  return useMutation({ mutationFn: (token: string) => authApi.confirmEmail(token).then((r) => r.data) });
}

/** POST /auth/email-verification/resend */
export function useResendVerification() {
  return useMutation({ mutationFn: (email: string) => authApi.resendVerification(email) });
}

/** POST /auth/password-reset/request. Always succeeds, so nobody learns which emails have accounts. */
export function useRequestPasswordReset() {
  return useMutation({ mutationFn: (email: string) => authApi.requestPasswordReset(email) });
}

/** POST /auth/password-reset/confirm */
export function useConfirmPasswordReset() {
  return useMutation({ mutationFn: ({ token, password }: { token: string; password: string }) => authApi.confirmPasswordReset(token, password) });
}

/** GET /account-activations/{token} */
export function useActivationLink(token: string) {
  return useQuery({
    queryKey: authKeys.activation(token),
    queryFn: () => authApi.activationLink(token).then((r) => r.data),
    enabled: !!token,
    ...linkQuery,
  });
}

/** POST /account-activations/{token}, then signs in. */
export function useActivate(token: string) {
  const { signIn } = useSession();
  return useMutation({
    mutationFn: async (password: string) => signIn((await authApi.activate(token, password)).data),
  });
}

/** GET /hr-invitations/{token} */
export function useHrInvitationLink(token: string) {
  return useQuery({
    queryKey: authKeys.hrInvitation(token),
    queryFn: () => authApi.hrInvitationLink(token).then((r) => r.data),
    enabled: !!token,
    ...linkQuery,
  });
}

/** POST /hr-invitations/{token}/accept */
export function useAcceptHrInvitation(token: string) {
  return useMutation({ mutationFn: (body: AcceptHrInvitationRequest) => authApi.acceptHrInvitation(token, body).then((r) => r.data) });
}

/** GET /company-registration-invitations/{token} */
export function useCompanyRegistrationLink(token: string) {
  return useQuery({
    queryKey: authKeys.companyRegistration(token),
    queryFn: () => authApi.companyRegistrationLink(token).then((r) => r.data),
    enabled: !!token,
    ...linkQuery,
  });
}

/** POST /company-registrations */
export function useRegisterCompany() {
  return useMutation({ mutationFn: (body: CompanyRegistrationRequest) => authApi.registerCompany(body).then((r) => r.data) });
}


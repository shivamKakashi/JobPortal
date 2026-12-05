'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSignedIn } from '@/features/auth/components/auth-provider';
import { companiesApi } from './api';
import type { CompanyUpdate, CompanyUserProfileUpdate, MembershipRole } from './types';

/**
 * Everything inside one company's workspace is keyed under ['companies', companyId, …], including
 * that company's jobs, applicants and talent searches (see jobs/, applications/ and talent/ queries).
 * Invalidating companyKeys.scope(companyId) refreshes the whole workspace.
 */
export const companyKeys = {
  all: ['companies'] as const,
  scope: (companyId: string) => ['companies', companyId] as const,
  detail: (companyId: string) => ['companies', companyId, 'detail'] as const,
  domains: (companyId: string) => ['companies', companyId, 'domains'] as const,
  members: (companyId: string) => ['companies', companyId, 'members'] as const,
  hrInvitations: (companyId: string) => ['companies', companyId, 'hr-invitations'] as const,
  membershipRequests: (companyId: string) => ['companies', companyId, 'membership-requests'] as const,
  recruiterProfile: ['companies', 'me', 'recruiter-profile'] as const,
};

/* ── Reads ── */

/** GET /companies/{c}. Keeps the ETag next to the data for edits. */
export function useCompanyRecord(companyId: string) {
  return useQuery({ queryKey: companyKeys.detail(companyId), queryFn: () => companiesApi.get(companyId), enabled: useSignedIn() && !!companyId });
}

/** GET /companies/{c}/domains */
export function useDomains(companyId: string) {
  return useQuery({ queryKey: companyKeys.domains(companyId), queryFn: () => companiesApi.domains(companyId), enabled: useSignedIn() });
}

/** GET /companies/{c}/members */
export function useMembers(companyId: string) {
  return useQuery({ queryKey: companyKeys.members(companyId), queryFn: () => companiesApi.members(companyId), enabled: useSignedIn() });
}

/** GET /companies/{c}/hr-invitations (admins) */
export function useHrInvitations(companyId: string) {
  return useQuery({ queryKey: companyKeys.hrInvitations(companyId), queryFn: () => companiesApi.hrInvitations(companyId), enabled: useSignedIn() });
}

/** GET /companies/{c}/membership-requests (admins). Pass enabled=false for HR users. */
export function useMembershipRequests(companyId: string, enabled = true) {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: companyKeys.membershipRequests(companyId),
    queryFn: () => companiesApi.membershipRequests(companyId),
    enabled: signedIn && enabled,
  });
}

/** GET /company-users/me/profile. Pass enabled=false for anyone who is not a company user. */
export function useMyRecruiterProfile(enabled = true) {
  const signedIn = useSignedIn();
  return useQuery({ queryKey: companyKeys.recruiterProfile, queryFn: () => companiesApi.myRecruiterProfile(), enabled: signedIn && enabled });
}

/* ── Writes ── */

/** Refreshes everything in this company's workspace after a write. */
function useRefreshCompany(companyId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: companyKeys.scope(companyId) });
}

/** PATCH /companies/{c} with If-Match. */
export function useUpdateCompany(companyId: string) {
  const refresh = useRefreshCompany(companyId);
  return useMutation({
    mutationFn: ({ body, etag }: { body: CompanyUpdate; etag: string | null }) => companiesApi.update(companyId, body, etag),
    onSuccess: refresh,
  });
}

/** POST /companies/{c}/domains */
export function useAddDomain(companyId: string) {
  const refresh = useRefreshCompany(companyId);
  return useMutation({ mutationFn: (domain: string) => companiesApi.addDomain(companyId, domain), onSuccess: refresh });
}

/** DELETE /companies/{c}/domains/{d} */
export function useRemoveDomain(companyId: string) {
  const refresh = useRefreshCompany(companyId);
  return useMutation({ mutationFn: (domainId: string) => companiesApi.removeDomain(companyId, domainId), onSuccess: refresh });
}

/** PATCH /companies/{c}/members/{u} */
export function useChangeMemberRole(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: MembershipRole }) => companiesApi.changeRole(companyId, userId, role),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: companyKeys.members(companyId) }),
  });
}

/** POST /companies/{c}/members/{u}/deactivation. LAST_ADMIN when removing the only admin. */
export function useDeactivateMember(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => companiesApi.deactivateMember(companyId, userId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: companyKeys.members(companyId) }),
  });
}

/** POST /companies/{c}/hr-invitations */
export function useInviteHr(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { email: string; membershipRole: MembershipRole; preApproved: boolean }) => companiesApi.inviteHr(companyId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: companyKeys.hrInvitations(companyId) }),
  });
}

/** POST …/hr-invitations/{i}/resend or …/revocation */
export function useInvitationAction(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ invitationId, action }: { invitationId: string; action: 'resend' | 'revoke' }) =>
      action === 'resend' ? companiesApi.resendInvitation(companyId, invitationId) : companiesApi.revokeInvitation(companyId, invitationId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: companyKeys.hrInvitations(companyId) }),
  });
}

/** POST …/membership-requests/{r}/decision */
export function useDecideMembership(companyId: string) {
  const refresh = useRefreshCompany(companyId);
  return useMutation({
    mutationFn: ({ requestId, decision }: { requestId: string; decision: 'APPROVED' | 'REJECTED' }) =>
      companiesApi.decideMembership(companyId, requestId, decision),
    onSuccess: refresh,
  });
}

/** PATCH /company-users/me/profile with If-Match. */
export function useUpdateMyRecruiterProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ body, etag }: { body: CompanyUserProfileUpdate; etag: string | null }) => companiesApi.updateMyRecruiterProfile(body, etag),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: companyKeys.recruiterProfile }),
  });
}

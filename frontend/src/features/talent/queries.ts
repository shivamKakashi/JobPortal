'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { useSignedIn } from '@/features/auth/components/auth-provider';
import { usePagedQuery } from '@/lib/query/paged';
import { talentApi } from './api';
import type { JobInvitationRequest, TalentQuery } from './types';

/** Keyed in the company's workspace: ['companies', companyId, 'talent', …]. */
export const talentKeys = {
  search: (companyId: string, filters: TalentQuery) => ['companies', companyId, 'talent', 'search', filters] as const,
  profile: (companyId: string, studentId: string) => ['companies', companyId, 'talent', 'profile', studentId] as const,
};

/** GET /companies/{c}/talent, cursor-paged. Pass enabled=false until the company is ACTIVE. */
export function useTalentSearch(companyId: string, filters: TalentQuery, enabled = true) {
  const signedIn = useSignedIn();
  return usePagedQuery(talentKeys.search(companyId, filters), (cursor) => talentApi.search(companyId, { ...filters, cursor }), {
    enabled: signedIn && enabled,
  });
}

/** GET /students/{id}/public-profile. Each view is logged for the student. */
export function usePublicProfile(companyId: string, studentId: string) {
  return useQuery({ queryKey: talentKeys.profile(companyId, studentId), queryFn: () => talentApi.publicProfile(studentId), enabled: useSignedIn() });
}

/** POST …/talent/{studentId}/job-invitations (Idempotency-Key). */
export function useInviteToApply(companyId: string, studentId: string) {
  return useMutation({ mutationFn: (body: JobInvitationRequest) => talentApi.inviteToApply(companyId, studentId, body) });
}

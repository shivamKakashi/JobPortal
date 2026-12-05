import { api, newIdempotencyKey } from '@/lib/api/client';
import type { JobInvitationRequest, PublicProfile, TalentQuery, TalentResult } from './types';

/** Talent search and job invitations (PRD §8.11). Only ACTIVE companies may search. */
export const talentApi = {
  search: (companyId: string, query: TalentQuery & { cursor?: string }) =>
    api.get<TalentResult[]>(`/companies/${companyId}/talent`, { query: { ...query } }),
  publicProfile: (studentId: string) => api.get<PublicProfile>(`/students/${studentId}/public-profile`),
  inviteToApply: (companyId: string, studentId: string, body: JobInvitationRequest, idempotencyKey = newIdempotencyKey()) =>
    api.post(`/companies/${companyId}/talent/${studentId}/job-invitations`, body, { idempotencyKey }),
};

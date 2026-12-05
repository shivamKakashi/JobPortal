import { api, newIdempotencyKey } from '@/lib/api/client';
import type { Company, CompanyUpdate, CompanyUserProfile, CompanyUserProfileUpdate, Domain, HrInvitation, Member, MembershipRequest, MembershipRole } from './types';

const base = (companyId: string) => `/companies/${companyId}`;

/** Company profile, domains and team (PRD §7.5–7.6), plus the recruiter's own profile. */
export const companiesApi = {
  get: (companyId: string) => api.get<Company>(base(companyId)),
  update: (companyId: string, body: CompanyUpdate, etag: string | null) => api.patch<Company>(base(companyId), body, { ifMatch: etag }),

  domains: (companyId: string) => api.get<Domain[]>(`${base(companyId)}/domains`),
  addDomain: (companyId: string, domain: string, idempotencyKey = newIdempotencyKey()) =>
    api.post<Domain>(`${base(companyId)}/domains`, { domain }, { idempotencyKey }),
  removeDomain: (companyId: string, domainId: string) => api.delete(`${base(companyId)}/domains/${domainId}`),

  members: (companyId: string) => api.get<Member[]>(`${base(companyId)}/members`),
  changeRole: (companyId: string, userId: string, role: MembershipRole) => api.patch(`${base(companyId)}/members/${userId}`, { role }),
  deactivateMember: (companyId: string, userId: string) => api.post(`${base(companyId)}/members/${userId}/deactivation`),

  hrInvitations: (companyId: string) => api.get<HrInvitation[]>(`${base(companyId)}/hr-invitations`),
  inviteHr: (companyId: string, body: { email: string; membershipRole: MembershipRole; preApproved: boolean }, idempotencyKey = newIdempotencyKey()) =>
    api.post<HrInvitation>(`${base(companyId)}/hr-invitations`, body, { idempotencyKey }),
  resendInvitation: (companyId: string, invitationId: string) => api.post(`${base(companyId)}/hr-invitations/${invitationId}/resend`),
  revokeInvitation: (companyId: string, invitationId: string) => api.post(`${base(companyId)}/hr-invitations/${invitationId}/revocation`),

  membershipRequests: (companyId: string) => api.get<MembershipRequest[]>(`${base(companyId)}/membership-requests`),
  decideMembership: (companyId: string, requestId: string, decision: 'APPROVED' | 'REJECTED') =>
    api.post(`${base(companyId)}/membership-requests/${requestId}/decision`, { decision }),

  myRecruiterProfile: () => api.get<CompanyUserProfile>('/company-users/me/profile'),
  updateMyRecruiterProfile: (body: CompanyUserProfileUpdate, etag: string | null) =>
    api.patch<CompanyUserProfile>('/company-users/me/profile', body, { ifMatch: etag }),
};

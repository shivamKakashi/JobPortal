import { api, newIdempotencyKey } from '@/lib/api/client';
import type {
  AcceptHrInvitationRequest,
  ActivationLink,
  CompanyRegistered,
  CompanyRegistrationLink,
  CompanyRegistrationRequest,
  CompleteRegistrationRequest,
  HrInvitationLink,
  LoginRequest,
  Me,
  RegistrationLink,
  SignedIn,
} from './types';

const t = encodeURIComponent;
const PUBLIC = { auth: false } as const;

/** Sign-in, session and every signed-out link (PRD §6.1, §7.1–7.3). POST /auth/refresh lives in lib/api/token-store.ts. */
export const authApi = {
  me: () => api.get<Me>('/auth/me'),
  login: (body: LoginRequest) => api.post<SignedIn>('/auth/login', body, PUBLIC),
  logout: () => api.post('/auth/logout'),
  logoutEverywhere: () => api.post('/auth/logout-all'),

  // Student sign-up
  startRegistration: (email: string) => api.post<{ message: string }>('/student-registrations', { email }, PUBLIC),
  registrationLink: (token: string) => api.get<RegistrationLink>(`/student-registrations/${t(token)}`, PUBLIC),
  completeRegistration: (body: CompleteRegistrationRequest, idempotencyKey = newIdempotencyKey()) =>
    api.post<SignedIn>('/student-registrations/complete', body, { ...PUBLIC, idempotencyKey }),

  // Email verification
  confirmEmail: (token: string) =>
    api.post<{ emailVerified: boolean; companyStatus?: string }>('/auth/email-verification/confirm', { token }, PUBLIC),
  resendVerification: (email: string) => api.post('/auth/email-verification/resend', { email }, PUBLIC),

  // Password reset
  requestPasswordReset: (email: string) => api.post('/auth/password-reset/request', { email }, PUBLIC),
  confirmPasswordReset: (token: string, newPassword: string) => api.post('/auth/password-reset/confirm', { token, newPassword }, PUBLIC),

  // Staff and company admin activation
  activationLink: (token: string) => api.get<ActivationLink>(`/account-activations/${t(token)}`, PUBLIC),
  activate: (token: string, password: string) => api.post<SignedIn>(`/account-activations/${t(token)}`, { password }, PUBLIC),

  // Recruiter invitation
  hrInvitationLink: (token: string) => api.get<HrInvitationLink>(`/hr-invitations/${t(token)}`, PUBLIC),
  acceptHrInvitation: (token: string, body: AcceptHrInvitationRequest, idempotencyKey = newIdempotencyKey()) =>
    api.post<{ status: 'PENDING' | 'ACTIVE' }>(`/hr-invitations/${t(token)}/accept`, body, { ...PUBLIC, idempotencyKey }),

  // Company registration (route A)
  companyRegistrationLink: (token: string) => api.get<CompanyRegistrationLink>(`/company-registration-invitations/${t(token)}`, PUBLIC),
  registerCompany: (body: CompanyRegistrationRequest, idempotencyKey = newIdempotencyKey()) =>
    api.post<CompanyRegistered>('/company-registrations', body, { ...PUBLIC, idempotencyKey }),
};

import type { CompanyStatus, MembershipRole } from '@/features/companies/types';
import type { CompletionLabel } from '@/features/student-profile/types';

export type Role = 'MASTER_ADMIN' | 'PORTAL_HR' | 'COMPANY_USER' | 'STUDENT';

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  emailVerified: boolean;
}

/** Body of every endpoint that signs someone in (login, refresh, activation, registration). */
export interface SignedIn {
  accessToken: string;
  expiresIn: number;
  user: SessionUser;
}

export interface MyMembership {
  companyId: string;
  companyName: string;
  companyStatus: CompanyStatus;
  role: MembershipRole;
  status: 'PENDING' | 'ACTIVE' | 'REJECTED' | 'DEACTIVATED';
}

/** GET /auth/me */
export interface Me extends SessionUser {
  status: 'PENDING_ACTIVATION' | 'ACTIVE' | 'DEACTIVATED';
  profileCompletion?: number;
  completionLabel?: CompletionLabel;
  memberships?: MyMembership[];
  emailDomainStatus?: 'COMPANY_DOMAIN' | 'PERSONAL_EMAIL';
}

export interface LoginRequest {
  email: string;
  password: string;
}

/* ── Emailed links (signed out) ── */

/** GET /student-registrations/{token} */
export interface RegistrationLink {
  email: string;
  firstName: string | null;
  lastName: string | null;
  expiresAt: string;
}

export interface CompleteRegistrationRequest {
  token: string;
  password: string;
  firstName: string;
  lastName: string;
}

/** GET /account-activations/{token} */
export interface ActivationLink {
  email: string;
  name: string;
  role: Role;
  companyName: string | null;
  expiresAt: string;
}

/** GET /hr-invitations/{token} */
export interface HrInvitationLink {
  companyId: string;
  companyName: string;
  email: string;
  membershipRole: MembershipRole;
  expiresAt: string;
  existingAccount: boolean;
}

export interface AcceptHrInvitationRequest {
  password: string;
  name?: string;
  designation?: string;
  phone?: string;
}

/** GET /company-registration-invitations/{token} */
export interface CompanyRegistrationLink {
  proposedCompanyName: string;
  contactEmail: string;
  expiresAt: string;
}

/** POST /company-registrations */
export interface CompanyRegistrationRequest {
  invitationToken: string;
  name: string;
  website: string;
  location: string;
  linkedinUrl: string | null;
  gstin: string | null;
  emailDomains: string[];
  adminName: string;
  adminEmail: string;
  adminPassword: string;
}

export interface CompanyRegistered {
  companyId: string;
  status: 'PENDING_ADMIN' | 'IN_REVIEW' | 'ACTIVE';
  adminEmailVerificationRequired: boolean;
}

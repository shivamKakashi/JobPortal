import type { LearnerType } from '@/features/student-profile/types';

export type CompanyStatus = 'PENDING_ADMIN' | 'IN_REVIEW' | 'ACTIVE' | 'REJECTED' | 'SUSPENDED';
export type MembershipRole = 'COMPANY_ADMIN' | 'COMPANY_HR';
export type ContactRevealStage = 'APPLIED' | 'SHORTLISTED' | 'INTERVIEW' | 'OFFERED';

export interface Domain {
  domainId: string;
  domain: string;
  verified: boolean;
  verifiedAt: string | null;
}

export interface TalentScope {
  cohorts: string[];
  batchYears: number[];
  programIds: string[];
  learnerTypes: LearnerType[];
}

export interface Company {
  companyId: string;
  name: string;
  website: string | null;
  location: string | null;
  linkedinUrl: string | null;
  gstin: string | null;
  description: string | null;
  industry: string | null;
  sizeRange: string | null;
  logoFileId: string | null;
  status: CompanyStatus;
  onboardingRoute: 'INVITE_LINK' | 'HILABS_CREATED';
  preApproved: boolean;
  restrictHrInvitesToDomains: boolean;
  contactRevealStage: ContactRevealStage;
  talentScope: TalentScope;
  assignedPortalHrId: string | null;
  createdAt: string;
  updatedAt: string;
  myRole?: MembershipRole;
  domains?: Domain[];
}

export type CompanyUpdate = Partial<
  Pick<Company, 'name' | 'website' | 'location' | 'linkedinUrl' | 'gstin' | 'industry' | 'sizeRange' | 'description' | 'restrictHrInvitesToDomains' | 'logoFileId'>
>;

export interface Member {
  userId: string;
  name: string;
  email: string;
  emailDomainStatus?: 'COMPANY_DOMAIN' | 'PERSONAL_EMAIL';
  role: MembershipRole;
  status: string;
  designation: string | null;
  joinedAt: string;
}

export interface HrInvitation {
  invitationId: string;
  invitedEmail: string;
  membershipRole: MembershipRole;
  preApproved: boolean;
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface MembershipRequest {
  requestId: string;
  userId: string;
  name: string;
  email: string;
  membershipRole: MembershipRole;
  designation: string | null;
  phone: string | null;
  requestedAt: string;
}

/** GET /company-users/me/profile */
export interface CompanyUserProfile {
  userId: string;
  name: string;
  email: string;
  designation: string | null;
  phone: string | null;
  linkedinUrl: string | null;
  photoFileId: string | null;
}

export type CompanyUserProfileUpdate = Pick<CompanyUserProfile, 'name' | 'designation' | 'phone' | 'linkedinUrl'>;

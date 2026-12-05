import { api, newIdempotencyKey } from '@/lib/api/client';
import type { Program, Skill } from '@/features/catalog/types';
import type {
  AdminCompany,
  AdminCompanyQuery,
  AllowlistEntry,
  AllowlistQuery,
  AuditLog,
  AuditQuery,
  CompanyDecision,
  CompanyInvitation,
  CompanyInvitationStatus,
  CompanyPermissions,
  AdminStudent,
  DirectoryStudent,
  Placement,
  PlacementDetail,
  PlacementQuery,
  ReapplyGrant,
  StudentDirectoryQuery,
  Enrolment,
  FeatureFlag,
  ImportReport,
  Metrics,
  NewCompany,
  NewCompanyInvitation,
  Override,
  PlatformSettingKey,
  PlatformSettings,
  SearchFilters,
  Staff,
  StaffRole,
} from './types';

const company = (companyId: string) => `/admin/companies/${companyId}`;
const invitations = '/admin/company-registration-invitations';

/** HiLabs staff endpoints (PRD §8.12–8.14). Most are MASTER_ADMIN and PORTAL_HR; staff and settings writes are MASTER_ADMIN only. */
export const adminApi = {
  metrics: () => api.get<Metrics>('/admin/metrics'),

  // Companies
  companies: (query: AdminCompanyQuery & { cursor?: string }) => api.get<AdminCompany[]>('/admin/companies', { query: { ...query } }),
  company: (companyId: string) => api.get<AdminCompany>(company(companyId)),
  createCompany: (body: NewCompany, idempotencyKey = newIdempotencyKey()) =>
    api.post<{ companyId: string }>('/admin/companies', body, { idempotencyKey }),
  verifyDomain: (companyId: string, domainId: string) => api.post(`${company(companyId)}/domains/${domainId}/verification`),
  decide: (companyId: string, d: CompanyDecision) =>
    d.kind === 'approve' || d.kind === 'reject'
      ? api.post(`${company(companyId)}/verification-decision`, {
          decision: d.kind === 'approve' ? 'APPROVED' : 'REJECTED',
          verificationChecklist: d.verificationChecklist,
          ...(d.reason ? { reason: d.reason } : {}),
        })
      : api.post(`${company(companyId)}/${d.kind === 'suspend' ? 'suspension' : 'reactivation'}`, { reason: d.reason }),
  updatePermissions: (companyId: string, body: CompanyPermissions, etag: string | null) =>
    api.patch(`${company(companyId)}/permissions`, body, { ifMatch: etag }),
  assign: (companyId: string, portalHrUserId: string, reason: string) => api.put(`${company(companyId)}/assignment`, { portalHrUserId, reason }),
  override: (body: Override, idempotencyKey = newIdempotencyKey()) => api.post('/admin/overrides', body, { idempotencyKey }),

  // Company invitations (route A)
  companyInvitations: (query: { status?: CompanyInvitationStatus; limit?: number; cursor?: string }) =>
    api.get<CompanyInvitation[]>(invitations, { query: { ...query } }),
  inviteCompany: (body: NewCompanyInvitation, idempotencyKey = newIdempotencyKey()) =>
    api.post<CompanyInvitation>(invitations, body, { idempotencyKey }),
  extendInvitation: (invitationId: string) => api.post(`${invitations}/${invitationId}/extension`),
  revokeInvitation: (invitationId: string) => api.post(`${invitations}/${invitationId}/revocation`),

  // Staff
  staff: () => api.get<Staff[]>('/admin/staff'),
  addStaff: (body: { name: string; email: string; role: StaffRole }, idempotencyKey = newIdempotencyKey()) =>
    api.post<Staff>('/admin/staff', body, { idempotencyKey }),
  deactivateStaff: (userId: string) => api.post<{ companiesNeedingReassignment?: unknown[] }>(`/admin/staff/${userId}/deactivation`),
  reactivateStaff: (userId: string) => api.post(`/admin/staff/${userId}/reactivation`),

  // Learner allowlist
  allowlist: (query: AllowlistQuery & { cursor?: string }) => api.get<AllowlistEntry[]>('/admin/student-allowlist', { query: { ...query } }),
  addAllowlistEntry: (body: { email: string; firstName?: string; lastName?: string } & Enrolment, idempotencyKey = newIdempotencyKey()) =>
    api.post<AllowlistEntry>('/admin/student-allowlist', body, { idempotencyKey }),
  revokeAllowlistEntry: (entryId: string) => api.post(`/admin/student-allowlist/${entryId}/revocation`),
  startImport: (body: { fileId: string } & Enrolment, idempotencyKey = newIdempotencyKey()) =>
    api.post<ImportReport>('/admin/student-email-imports', body, { idempotencyKey }),
  importReport: (importId: string) => api.get<ImportReport>(`/admin/student-email-imports/${importId}`),

  // Oversight (PRD v4.1 §7.11). PORTAL_HR sees applications at their assigned companies only.
  students: (query: StudentDirectoryQuery & { cursor?: string }) => api.get<DirectoryStudent[]>('/admin/students', { query: { ...query } }),
  student: (studentId: string) => api.get<AdminStudent>(`/admin/students/${studentId}`),
  studentApplications: (studentId: string, query: { limit?: number; cursor?: string }) =>
    api.get<Placement[]>(`/admin/students/${studentId}/applications`, { query: { ...query } }),
  placements: (query: PlacementQuery & { cursor?: string }) => api.get<Placement[]>('/admin/applications', { query: { ...query } }),
  placement: (applicationId: string) => api.get<PlacementDetail>(`/admin/applications/${applicationId}`),

  // Student account tools
  deactivateStudent: (studentId: string, reason?: string) => api.post(`/admin/students/${studentId}/deactivation`, reason ? { reason } : {}),
  reactivateStudent: (studentId: string, reason?: string) => api.post(`/admin/students/${studentId}/reactivation`, reason ? { reason } : {}),
  reapplyGrants: (studentId: string) => api.get<ReapplyGrant[]>(`/admin/students/${studentId}/reapply-grants`),
  grantReapply: (studentId: string, jobId: string, reason: string, idempotencyKey = newIdempotencyKey()) =>
    api.post(`/admin/students/${studentId}/reapply-grants`, { jobId, reason }, { idempotencyKey }),
  correctEnrolment: (studentId: string, body: Enrolment) => api.patch(`/admin/students/${studentId}/enrollment`, body),

  // Catalog
  createProgram: (body: { code: string; name: string }, idempotencyKey = newIdempotencyKey()) =>
    api.post<Program>('/admin/programs', body, { idempotencyKey }),
  updateProgram: (programId: string, body: { name: string; status: 'ACTIVE' | 'COMPLETED' }) => api.patch<Program>(`/admin/programs/${programId}`, body),
  createSkill: (name: string, idempotencyKey = newIdempotencyKey()) => api.post<Skill>('/admin/skills', { name }, { idempotencyKey }),
  updateSkill: (skillId: string, body: { name: string } | { mergeIntoSkillId: string }) => api.patch<Skill>(`/admin/skills/${skillId}`, body),

  // Platform
  settings: () => api.get<PlatformSettings>('/admin/platform-settings'),
  updateSettings: (body: Partial<Record<PlatformSettingKey, number>>, etag: string | null) =>
    api.patch<PlatformSettings>('/admin/platform-settings', body, { ifMatch: etag }),
  featureFlags: () => api.get<FeatureFlag[]>('/admin/feature-flags'),
  setFeatureFlag: (key: string, enabled: boolean) => api.patch<FeatureFlag>(`/admin/feature-flags/${key}`, { enabled }),
  searchFilters: () => api.get<SearchFilters>('/admin/search-filters'),
  saveSearchFilters: (body: SearchFilters) => api.put<SearchFilters>('/admin/search-filters', body),

  auditLogs: (query: AuditQuery & { cursor?: string }) => api.get<AuditLog[]>('/admin/audit-logs', { query: { ...query } }),
};

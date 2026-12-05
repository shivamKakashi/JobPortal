'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSignedIn } from '@/features/auth/components/auth-provider';
import { catalogKeys } from '@/features/catalog/queries';
import { usePagedQuery } from '@/lib/query/paged';
import { adminApi } from './api';
import type {
  AdminCompanyQuery,
  AllowlistQuery,
  AuditQuery,
  CompanyDecision,
  CompanyInvitationStatus,
  CompanyPermissions,
  Enrolment,
  NewCompany,
  NewCompanyInvitation,
  PlacementQuery,
  StudentDirectoryQuery,
  Override,
  PlatformSettingKey,
  SearchFilters,
  StaffRole,
  StudentAction,
} from './types';

/**
 * Keyed under ['admin', …]. A company decision or an override can change counts anywhere in the
 * console, so those refresh adminKeys.all. Catalog edits refresh the shared catalog keys.
 */
export const adminKeys = {
  all: ['admin'] as const,
  metrics: ['admin', 'metrics'] as const,
  companies: ['admin', 'companies'] as const,
  companyList: (filters: AdminCompanyQuery) => ['admin', 'companies', 'list', filters] as const,
  companyPages: (filters: AdminCompanyQuery) => ['admin', 'companies', 'pages', filters] as const,
  company: (companyId: string) => ['admin', 'companies', 'detail', companyId] as const,
  invitations: ['admin', 'company-invitations'] as const,
  invitationPages: (filters: object) => ['admin', 'company-invitations', filters] as const,
  staff: ['admin', 'staff'] as const,
  allowlist: ['admin', 'allowlist'] as const,
  allowlistPages: (filters: AllowlistQuery) => ['admin', 'allowlist', filters] as const,
  settings: ['admin', 'platform-settings'] as const,
  featureFlags: ['admin', 'feature-flags'] as const,
  searchFilters: ['admin', 'search-filters'] as const,
  auditPages: (filters: AuditQuery) => ['admin', 'audit', filters] as const,
  students: ['admin', 'students'] as const,
  studentPages: (filters: StudentDirectoryQuery) => ['admin', 'students', 'pages', filters] as const,
  student: (studentId: string) => ['admin', 'students', 'detail', studentId] as const,
  studentApplications: (studentId: string) => ['admin', 'students', 'applications', studentId] as const,
  placements: ['admin', 'placements'] as const,
  placementPages: (filters: PlacementQuery) => ['admin', 'placements', 'pages', filters] as const,
  placement: (applicationId: string) => ['admin', 'placements', 'detail', applicationId] as const,
};

function useInvalidate(key: readonly unknown[]) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: key });
}

/* ── Overview ── */

export function useMetrics() {
  return useQuery({ queryKey: adminKeys.metrics, queryFn: () => adminApi.metrics(), enabled: useSignedIn() });
}

/* ── Companies ── */

/** GET /admin/companies, first page only (overview's review queue). */
export function useAdminCompanies(filters: AdminCompanyQuery) {
  return useQuery({ queryKey: adminKeys.companyList(filters), queryFn: () => adminApi.companies(filters), enabled: useSignedIn() });
}

export function useAdminCompanyPages(filters: AdminCompanyQuery) {
  return usePagedQuery(adminKeys.companyPages(filters), (cursor) => adminApi.companies({ ...filters, cursor }), { enabled: useSignedIn() });
}

/** GET /admin/companies/{id}. Keeps the ETag for permission changes. */
export function useAdminCompany(companyId: string) {
  return useQuery({ queryKey: adminKeys.company(companyId), queryFn: () => adminApi.company(companyId), enabled: useSignedIn() && !!companyId });
}

/** POST /admin/companies (route B). Resolves to the new company's id. */
export function useCreateCompany() {
  const refresh = useInvalidate(adminKeys.companies);
  return useMutation({ mutationFn: (body: NewCompany) => adminApi.createCompany(body).then((r) => r.data.companyId), onSuccess: refresh });
}

export function useVerifyDomain(companyId: string) {
  const refresh = useInvalidate(adminKeys.company(companyId));
  return useMutation({ mutationFn: (domainId: string) => adminApi.verifyDomain(companyId, domainId), onSuccess: refresh });
}

/** Approve, reject, suspend or reactivate. Refreshes the whole console (counts change). */
export function useCompanyDecision(companyId: string) {
  const refresh = useInvalidate(adminKeys.all);
  return useMutation({ mutationFn: (decision: CompanyDecision) => adminApi.decide(companyId, decision), onSuccess: refresh });
}

/** PATCH …/permissions with If-Match. */
export function useUpdatePermissions(companyId: string) {
  const refresh = useInvalidate(adminKeys.company(companyId));
  return useMutation({
    mutationFn: ({ body, etag }: { body: CompanyPermissions; etag: string | null }) => adminApi.updatePermissions(companyId, body, etag),
    onSuccess: refresh,
  });
}

/** PUT …/assignment (HiLabs Admin only). */
export function useAssignCompany(companyId: string) {
  const refresh = useInvalidate(adminKeys.company(companyId));
  return useMutation({
    mutationFn: ({ portalHrUserId, reason }: { portalHrUserId: string; reason: string }) => adminApi.assign(companyId, portalHrUserId, reason),
    onSuccess: refresh,
  });
}

/** POST /admin/overrides (HiLabs Admin only, Idempotency-Key). */
export function useApplyOverride() {
  const refresh = useInvalidate(adminKeys.all);
  return useMutation({ mutationFn: (body: Override) => adminApi.override(body), onSuccess: refresh });
}

/* ── Company invitations ── */

export function useCompanyInvitationPages(filters: { status?: CompanyInvitationStatus; limit?: number }) {
  return usePagedQuery(adminKeys.invitationPages(filters), (cursor) => adminApi.companyInvitations({ ...filters, cursor }), { enabled: useSignedIn() });
}

export function useInviteCompany() {
  const refresh = useInvalidate(adminKeys.invitations);
  return useMutation({ mutationFn: (body: NewCompanyInvitation) => adminApi.inviteCompany(body), onSuccess: refresh });
}

export function useCompanyInvitationAction() {
  const refresh = useInvalidate(adminKeys.invitations);
  return useMutation({
    mutationFn: ({ invitationId, action }: { invitationId: string; action: 'extend' | 'revoke' }) =>
      action === 'extend' ? adminApi.extendInvitation(invitationId) : adminApi.revokeInvitation(invitationId),
    onSuccess: refresh,
  });
}

/* ── Staff ── */

/** GET /admin/staff (HiLabs Admin only). Pass enabled=false for HiLabs HR. */
export function useStaff(enabled = true) {
  const signedIn = useSignedIn();
  return useQuery({ queryKey: adminKeys.staff, queryFn: () => adminApi.staff(), enabled: signedIn && enabled });
}

export function useAddStaff() {
  const refresh = useInvalidate(adminKeys.staff);
  return useMutation({ mutationFn: (body: { name: string; email: string; role: StaffRole }) => adminApi.addStaff(body), onSuccess: refresh });
}

/** Deactivate resolves to how many companies now need a new HiLabs HR. */
export function useStaffAction() {
  const refresh = useInvalidate(adminKeys.staff);
  return useMutation({
    mutationFn: async ({ userId, action }: { userId: string; action: 'deactivate' | 'reactivate' }) => {
      if (action === 'reactivate') {
        await adminApi.reactivateStaff(userId);
        return 0;
      }
      const { data } = await adminApi.deactivateStaff(userId);
      return data?.companiesNeedingReassignment?.length ?? 0;
    },
    onSuccess: refresh,
  });
}

/* ── Learner allowlist and student tools ── */

export function useAllowlistPages(filters: AllowlistQuery) {
  return usePagedQuery(adminKeys.allowlistPages(filters), (cursor) => adminApi.allowlist({ ...filters, cursor }), { enabled: useSignedIn() });
}

export function useAddAllowlistEntry() {
  const refresh = useInvalidate(adminKeys.allowlist);
  return useMutation({
    mutationFn: (body: { email: string; firstName?: string; lastName?: string } & Enrolment) => adminApi.addAllowlistEntry(body),
    onSuccess: refresh,
  });
}

export function useRevokeAllowlistEntry() {
  const refresh = useInvalidate(adminKeys.allowlist);
  return useMutation({ mutationFn: (entryId: string) => adminApi.revokeAllowlistEntry(entryId), onSuccess: refresh });
}

/**
 * Starts a CSV import for an uploaded file and polls every 2 s (up to 80 s) until it finishes.
 * Resolves to the report, which may still say PROCESSING if it ran longer.
 */
export function useImportAllowlist() {
  const refresh = useInvalidate(adminKeys.allowlist);
  return useMutation({
    mutationFn: async (body: { fileId: string } & Enrolment) => {
      const { data } = await adminApi.startImport(body);
      let report = data;
      for (let i = 0; i < 40 && report.status === 'PROCESSING'; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        report = (await adminApi.importReport(data.importId)).data;
      }
      return report;
    },
    onSuccess: refresh,
  });
}

/* ── Oversight ── */

/** GET /admin/students: the learner directory, cursor-paged. */
export function useStudentDirectory(filters: StudentDirectoryQuery) {
  return usePagedQuery(adminKeys.studentPages(filters), (cursor) => adminApi.students({ ...filters, cursor }), { enabled: useSignedIn() });
}

/** GET /admin/students/{id} */
export function useAdminStudent(studentId: string) {
  return useQuery({ queryKey: adminKeys.student(studentId), queryFn: () => adminApi.student(studentId), enabled: useSignedIn() });
}

/** GET /admin/students/{id}/applications, read-only history. */
export function useAdminStudentApplications(studentId: string) {
  return usePagedQuery(adminKeys.studentApplications(studentId), (cursor) => adminApi.studentApplications(studentId, { cursor }), { enabled: useSignedIn() });
}

/** GET /admin/students/{id}/reapply-grants */
export function useReapplyGrants(studentId: string) {
  return useQuery({ queryKey: [...adminKeys.student(studentId), 'reapply-grants'], queryFn: () => adminApi.reapplyGrants(studentId), enabled: useSignedIn() });
}

/** GET /admin/applications: placement tracking, cursor-paged. */
export function usePlacements(filters: PlacementQuery) {
  return usePagedQuery(adminKeys.placementPages(filters), (cursor) => adminApi.placements({ ...filters, cursor }), { enabled: useSignedIn() });
}

/** GET /admin/applications/{id}: one application with its stage history. */
export function usePlacement(applicationId: string | undefined) {
  return useQuery({
    queryKey: adminKeys.placement(applicationId ?? ''),
    queryFn: () => adminApi.placement(applicationId!),
    enabled: useSignedIn() && !!applicationId,
  });
}

/** Account tools for one student, by user id. */
export function useStudentAction(studentId: string) {
  const refresh = useInvalidate(adminKeys.students);
  return useMutation({
    onSuccess: refresh,
    mutationFn: (action: StudentAction): Promise<unknown> => {
      switch (action.type) {
        case 'deactivate':
          return adminApi.deactivateStudent(studentId, action.reason);
        case 'reactivate':
          return adminApi.reactivateStudent(studentId, action.reason);
        case 'reapply':
          return adminApi.grantReapply(studentId, action.jobId, action.reason);
        case 'enrolment':
          return adminApi.correctEnrolment(studentId, action.enrolment);
      }
    },
  });
}

/* ── Catalog ── */

export function useSaveProgram() {
  const refresh = useInvalidate(catalogKeys.programs);
  return useMutation({
    mutationFn: (p: { programId: string; name: string; status: 'ACTIVE' | 'COMPLETED' } | { programId?: undefined; code: string; name: string }): Promise<unknown> =>
      'code' in p ? adminApi.createProgram({ code: p.code, name: p.name }) : adminApi.updateProgram(p.programId, { name: p.name, status: p.status }),
    onSuccess: refresh,
  });
}

export function useAddSkill() {
  const refresh = useInvalidate(catalogKeys.skills);
  return useMutation({ mutationFn: (name: string) => adminApi.createSkill(name), onSuccess: refresh });
}

/** Rename a skill, or merge it into another (its students and jobs move over). */
export function useEditSkill(skillId: string) {
  const refresh = useInvalidate(catalogKeys.skills);
  return useMutation({ mutationFn: (body: { name: string } | { mergeIntoSkillId: string }) => adminApi.updateSkill(skillId, body), onSuccess: refresh });
}

/* ── Platform ── */

export function usePlatformSettings() {
  return useQuery({ queryKey: adminKeys.settings, queryFn: () => adminApi.settings(), enabled: useSignedIn() });
}

/** PATCH /admin/platform-settings with If-Match (HiLabs Admin only). */
export function useUpdatePlatformSettings() {
  const refresh = useInvalidate(adminKeys.settings);
  return useMutation({
    mutationFn: ({ body, etag }: { body: Partial<Record<PlatformSettingKey, number>>; etag: string | null }) => adminApi.updateSettings(body, etag),
    onSuccess: refresh,
  });
}

export function useFeatureFlags(enabled = true) {
  const signedIn = useSignedIn();
  return useQuery({ queryKey: adminKeys.featureFlags, queryFn: () => adminApi.featureFlags(), enabled: signedIn && enabled });
}

export function useSetFeatureFlag() {
  const refresh = useInvalidate(adminKeys.featureFlags);
  return useMutation({ mutationFn: ({ key, enabled }: { key: string; enabled: boolean }) => adminApi.setFeatureFlag(key, enabled), onSuccess: refresh });
}

export function useSearchFilters() {
  return useQuery({ queryKey: adminKeys.searchFilters, queryFn: () => adminApi.searchFilters(), enabled: useSignedIn() });
}

export function useSaveSearchFilters() {
  const refresh = useInvalidate(adminKeys.searchFilters);
  return useMutation({ mutationFn: (body: SearchFilters) => adminApi.saveSearchFilters(body), onSuccess: refresh });
}

/* ── Audit ── */

export function useAuditLogPages(filters: AuditQuery) {
  return usePagedQuery(adminKeys.auditPages(filters), (cursor) => adminApi.auditLogs({ ...filters, cursor }), { enabled: useSignedIn() });
}

'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSignedIn } from '@/features/auth/components/auth-provider';
import { companyKeys } from '@/features/companies/queries';
import { jobKeys } from '@/features/jobs/queries';
import { usePagedQuery } from '@/lib/query/paged';
import { applicationsApi } from './api';
import type { ApplyRequest, CompanyApplicationsQuery, MyApplicationQuery, PipelineQuery, StageMove, WithdrawRequest } from './types';

/**
 * The student's applications are keyed under ['applications', …]. A company's applicants sit in
 * its workspace, ['companies', companyId, 'applications', …], so a stage move can refresh the
 * whole workspace (pipeline counts, job counts, overview) with companyKeys.scope(companyId).
 */
export const applicationKeys = {
  mine: ['applications', 'mine'] as const,
  mineList: (filters: MyApplicationQuery) => ['applications', 'mine', 'list', filters] as const,
  minePages: (filters: MyApplicationQuery) => ['applications', 'mine', 'pages', filters] as const,
  detail: (applicationId: string) => ['applications', 'detail', applicationId] as const,
  pipeline: (companyId: string, jobId: string, filters: PipelineQuery) => ['companies', companyId, 'applications', 'pipeline', jobId, filters] as const,
  companyList: (companyId: string, filters: CompanyApplicationsQuery) => ['companies', companyId, 'applications', 'all', filters] as const,
  stageCounts: (companyId: string, jobId?: string) => ['companies', companyId, 'applications', 'stage-counts', jobId ?? null] as const,
  candidate: (companyId: string, applicationId: string) => ['companies', companyId, 'applications', 'detail', applicationId] as const,
  notes: (companyId: string, applicationId: string) => ['companies', companyId, 'applications', 'notes', applicationId] as const,
};

/* ── Student side ── */

/** GET /students/me/applications, one page (dashboard). */
export function useMyApplications(filters: MyApplicationQuery = {}) {
  return useQuery({ queryKey: applicationKeys.mineList(filters), queryFn: () => applicationsApi.mine(filters), enabled: useSignedIn() });
}

/** GET /students/me/applications, cursor-paged. */
export function useMyApplicationPages(filters: MyApplicationQuery) {
  return usePagedQuery(applicationKeys.minePages(filters), (cursor) => applicationsApi.mine({ ...filters, cursor }), { enabled: useSignedIn() });
}

/** GET /applications/{id} */
export function useApplication(applicationId: string) {
  return useQuery({ queryKey: applicationKeys.detail(applicationId), queryFn: () => applicationsApi.get(applicationId), enabled: useSignedIn() });
}

/** POST /jobs/{jobId}/applications (Idempotency-Key). Resolves to the new application. */
export function useApply(jobId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ApplyRequest) => applicationsApi.apply(jobId, body).then((r) => r.data),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: jobKeys.all }),
        queryClient.invalidateQueries({ queryKey: applicationKeys.mine }),
      ]),
  });
}

/** POST /applications/{id}/withdrawal */
export function useWithdraw(applicationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: WithdrawRequest) => applicationsApi.withdraw(applicationId, body),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: applicationKeys.detail(applicationId) }),
        queryClient.invalidateQueries({ queryKey: applicationKeys.mine }),
        queryClient.invalidateQueries({ queryKey: jobKeys.all }),
      ]),
  });
}

/* ── Recruiter side ── */

/** GET /companies/{c}/jobs/{jobId}/applications, cursor-paged. */
export function usePipeline(companyId: string, jobId: string, filters: PipelineQuery, enabled = true) {
  const signedIn = useSignedIn();
  return usePagedQuery(applicationKeys.pipeline(companyId, jobId, filters), (cursor) => applicationsApi.pipeline(companyId, jobId, { ...filters, cursor }), {
    enabled: signedIn && enabled,
  });
}

/** GET /companies/{c}/applications: applicants across every job, cursor-paged. */
export function useCompanyApplications(companyId: string, filters: CompanyApplicationsQuery) {
  return usePagedQuery(applicationKeys.companyList(companyId, filters), (cursor) => applicationsApi.companyApplications(companyId, { ...filters, cursor }), {
    enabled: useSignedIn(),
  });
}

/** GET /companies/{c}/applications/stage-counts, for one job or the whole company. */
export function useStageCounts(companyId: string, jobId?: string) {
  return useQuery({ queryKey: applicationKeys.stageCounts(companyId, jobId), queryFn: () => applicationsApi.stageCounts(companyId, jobId), enabled: useSignedIn() });
}

/** GET /companies/{c}/applications/{id}. Keeps the ETag for stage moves. */
export function useCandidate(companyId: string, applicationId: string) {
  return useQuery({
    queryKey: applicationKeys.candidate(companyId, applicationId),
    queryFn: () => applicationsApi.candidate(companyId, applicationId),
    enabled: useSignedIn(),
  });
}

/**
 * POST …/stage-transitions with If-Match. On success the whole workspace refreshes; on failure
 * (usually a stale ETag) the candidate reloads so the recruiter sees the current stage.
 */
export function useMoveStage(companyId: string, applicationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ move, etag }: { move: StageMove; etag: string | null }) => applicationsApi.moveStage(companyId, applicationId, move, etag),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: companyKeys.scope(companyId) }),
    onError: () => queryClient.invalidateQueries({ queryKey: applicationKeys.candidate(companyId, applicationId) }),
  });
}

/** POST /companies/{c}/applications/stage-transitions/bulk. Resolves to { moved, failed }. */
export function useBulkMoveStage(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: StageMove & { applicationIds: string[] }) => applicationsApi.bulkMove(companyId, body).then((r) => r.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: companyKeys.scope(companyId) }),
  });
}

/** GET …/notes */
export function useNotes(companyId: string, applicationId: string) {
  return useQuery({
    queryKey: applicationKeys.notes(companyId, applicationId),
    queryFn: () => applicationsApi.notes(companyId, applicationId),
    enabled: useSignedIn(),
  });
}

export type NoteAction = { type: 'add'; body: string } | { type: 'edit'; noteId: string; body: string } | { type: 'delete'; noteId: string };

/** Add, edit or delete a private note. */
export function useNoteAction(companyId: string, applicationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: NoteAction): Promise<unknown> => {
      switch (action.type) {
        case 'add':
          return applicationsApi.addNote(companyId, applicationId, action.body);
        case 'edit':
          return applicationsApi.editNote(companyId, applicationId, action.noteId, action.body);
        case 'delete':
          return applicationsApi.deleteNote(companyId, applicationId, action.noteId);
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: applicationKeys.notes(companyId, applicationId) }),
  });
}

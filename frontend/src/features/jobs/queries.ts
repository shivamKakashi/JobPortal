'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSignedIn } from '@/features/auth/components/auth-provider';
import { usePagedQuery } from '@/lib/query/paged';
import { jobsApi } from './api';
import type { CompanyJobQuery, JobDraft, JobSearchQuery } from './types';

/**
 * Student-side job data is keyed under ['jobs', …]. A company's own jobs sit in its workspace,
 * ['companies', companyId, 'jobs', …], so a company-wide refresh covers them.
 */
export const jobKeys = {
  all: ['jobs'] as const,
  search: (filters: JobSearchQuery) => ['jobs', 'search', filters] as const,
  latest: (filters: JobSearchQuery) => ['jobs', 'latest', filters] as const,
  detail: (jobId: string) => ['jobs', 'detail', jobId] as const,
  saved: ['jobs', 'saved'] as const,
  company: (companyId: string) => ['companies', companyId, 'jobs'] as const,
  companyList: (companyId: string, filters: CompanyJobQuery) => ['companies', companyId, 'jobs', 'list', filters] as const,
  companyPages: (companyId: string, filters: CompanyJobQuery) => ['companies', companyId, 'jobs', 'pages', filters] as const,
  companyJob: (companyId: string, jobId: string) => ['companies', companyId, 'jobs', 'detail', jobId] as const,
};

/* ── Student side ── */

/** GET /jobs, cursor-paged: "Load more" calls fetchNextPage(). */
export function useJobSearch(filters: JobSearchQuery) {
  return usePagedQuery(jobKeys.search(filters), (cursor) => jobsApi.search({ ...filters, cursor }), { enabled: useSignedIn() });
}

/** GET /jobs, first page only (dashboard "Newest openings"). */
export function useLatestJobs(filters: JobSearchQuery) {
  return useQuery({ queryKey: jobKeys.latest(filters), queryFn: () => jobsApi.search(filters), enabled: useSignedIn() });
}

/** GET /jobs/{jobId} */
export function useJob(jobId: string) {
  return useQuery({ queryKey: jobKeys.detail(jobId), queryFn: () => jobsApi.get(jobId), enabled: useSignedIn() });
}

/** GET /students/me/saved-jobs */
export function useSavedJobs() {
  return useQuery({ queryKey: jobKeys.saved, queryFn: () => jobsApi.savedJobs(), enabled: useSignedIn() });
}

/** PUT / DELETE /students/me/saved-jobs/{jobId}. Refreshes saved jobs and every job list. */
export function useToggleSavedJob(jobId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (save: boolean) => (save ? jobsApi.save(jobId) : jobsApi.unsave(jobId)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: jobKeys.all }),
  });
}

/* ── Company side ── */

/** GET /companies/{c}/jobs, one page (overview, invite dialog). */
export function useCompanyJobs(companyId: string, filters: CompanyJobQuery = {}) {
  return useQuery({
    queryKey: jobKeys.companyList(companyId, filters),
    queryFn: () => jobsApi.listForCompany(companyId, filters),
    enabled: useSignedIn(),
  });
}

/** GET /companies/{c}/jobs, cursor-paged (jobs list). */
export function useCompanyJobPages(companyId: string, filters: CompanyJobQuery) {
  return usePagedQuery(jobKeys.companyPages(companyId, filters), (cursor) => jobsApi.listForCompany(companyId, { ...filters, cursor }), {
    enabled: useSignedIn(),
  });
}

/** GET /companies/{c}/jobs/{jobId}. Keeps the ETag for edits. Pass jobId=null to wait. */
export function useCompanyJob(companyId: string, jobId: string | null) {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: jobKeys.companyJob(companyId, jobId ?? ''),
    queryFn: () => jobsApi.getForCompany(companyId, jobId!),
    enabled: signedIn && !!jobId,
  });
}

function useRefreshCompanyJobs(companyId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: jobKeys.company(companyId) });
}

/** POST /companies/{c}/jobs (Idempotency-Key). */
export function useCreateJob(companyId: string) {
  const refresh = useRefreshCompanyJobs(companyId);
  return useMutation({ mutationFn: (body: JobDraft) => jobsApi.create(companyId, body).then((r) => r.data), onSuccess: refresh });
}

/** PATCH /companies/{c}/jobs/{jobId} with If-Match. */
export function useUpdateJob(companyId: string, jobId: string) {
  const refresh = useRefreshCompanyJobs(companyId);
  return useMutation({
    mutationFn: ({ body, etag }: { body: JobDraft; etag: string | null }) => jobsApi.update(companyId, jobId, body, etag),
    onSuccess: refresh,
  });
}

export type JobAction = { type: 'publish' } | { type: 'close'; reason?: string } | { type: 'copy' } | { type: 'delete' };

/** Publish, close, duplicate or delete a job. `copy` resolves to the new draft. */
export function useJobAction(companyId: string, jobId: string) {
  const refresh = useRefreshCompanyJobs(companyId);
  return useMutation({
    mutationFn: async (action: JobAction) => {
      switch (action.type) {
        case 'publish':
          return (await jobsApi.publish(companyId, jobId)).data;
        case 'close':
          return (await jobsApi.close(companyId, jobId, action.reason)).data;
        case 'copy':
          return (await jobsApi.copy(companyId, jobId)).data;
        case 'delete':
          await jobsApi.remove(companyId, jobId);
          return null;
      }
    },
    onSuccess: refresh,
  });
}

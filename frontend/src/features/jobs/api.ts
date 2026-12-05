import { api, newIdempotencyKey } from '@/lib/api/client';
import type { CompanyJob, CompanyJobQuery, JobDetail, JobDraft, JobSearchQuery, JobSummary } from './types';

const companyJobs = (companyId: string) => `/companies/${companyId}/jobs`;

/** Job endpoints (PRD §7.7, §8.9) plus saved jobs. */
export const jobsApi = {
  // Student side
  search: (query: JobSearchQuery & { cursor?: string }) => api.get<JobSummary[]>('/jobs', { query: { ...query } }),
  get: (jobId: string) => api.get<JobDetail>(`/jobs/${jobId}`),
  savedJobs: () => api.get<JobSummary[]>('/students/me/saved-jobs'),
  save: (jobId: string) => api.put(`/students/me/saved-jobs/${jobId}`),
  unsave: (jobId: string) => api.delete(`/students/me/saved-jobs/${jobId}`),

  // Company side
  listForCompany: (companyId: string, query: CompanyJobQuery & { cursor?: string } = {}) =>
    api.get<CompanyJob[]>(companyJobs(companyId), { query: { ...query } }),
  getForCompany: (companyId: string, jobId: string) => api.get<CompanyJob>(`${companyJobs(companyId)}/${jobId}`),
  create: (companyId: string, body: JobDraft, idempotencyKey = newIdempotencyKey()) =>
    api.post<CompanyJob>(companyJobs(companyId), body, { idempotencyKey }),
  update: (companyId: string, jobId: string, body: JobDraft, etag: string | null) =>
    api.patch<CompanyJob>(`${companyJobs(companyId)}/${jobId}`, body, { ifMatch: etag }),
  publish: (companyId: string, jobId: string) => api.post<CompanyJob>(`${companyJobs(companyId)}/${jobId}/publication`),
  close: (companyId: string, jobId: string, reason?: string) =>
    api.post<CompanyJob>(`${companyJobs(companyId)}/${jobId}/closure`, reason ? { reason } : {}),
  copy: (companyId: string, jobId: string, idempotencyKey = newIdempotencyKey()) =>
    api.post<CompanyJob>(`${companyJobs(companyId)}/${jobId}/copies`, undefined, { idempotencyKey }),
  remove: (companyId: string, jobId: string) => api.delete(`${companyJobs(companyId)}/${jobId}`),
};

import { api, newIdempotencyKey } from '@/lib/api/client';
import type {
  ApplyRequest,
  BulkMoveResult,
  CompanyApplicationItem,
  CompanyApplicationsQuery,
  MyApplicationQuery,
  Note,
  PipelineItem,
  PipelineQuery,
  RecruiterApplication,
  StageCounts,
  StageMove,
  StudentApplication,
  WithdrawRequest,
} from './types';

const companyApplication = (companyId: string, applicationId: string) => `/companies/${companyId}/applications/${applicationId}`;

/** Application endpoints (PRD §7.8, §8.10): the student's side, then the recruiter's. */
export const applicationsApi = {
  // Student side
  apply: (jobId: string, body: ApplyRequest, idempotencyKey = newIdempotencyKey()) =>
    api.post<StudentApplication>(`/jobs/${jobId}/applications`, body, { idempotencyKey }),
  mine: (query: MyApplicationQuery & { cursor?: string }) => api.get<StudentApplication[]>('/students/me/applications', { query: { ...query } }),
  get: (applicationId: string) => api.get<StudentApplication>(`/applications/${applicationId}`),
  withdraw: (applicationId: string, body: WithdrawRequest) => api.post(`/applications/${applicationId}/withdrawal`, body),

  // Recruiter side
  pipeline: (companyId: string, jobId: string, query: PipelineQuery & { cursor?: string }) =>
    api.get<PipelineItem[]>(`/companies/${companyId}/jobs/${jobId}/applications`, { query: { ...query } }),
  companyApplications: (companyId: string, query: CompanyApplicationsQuery & { cursor?: string }) =>
    api.get<CompanyApplicationItem[]>(`/companies/${companyId}/applications`, { query: { ...query } }),
  stageCounts: (companyId: string, jobId?: string) => api.get<StageCounts>(`/companies/${companyId}/applications/stage-counts`, { query: { jobId } }),
  candidate: (companyId: string, applicationId: string) => api.get<RecruiterApplication>(companyApplication(companyId, applicationId)),
  moveStage: (companyId: string, applicationId: string, body: StageMove, etag: string | null) =>
    api.post(`${companyApplication(companyId, applicationId)}/stage-transitions`, body, { ifMatch: etag }),
  bulkMove: (companyId: string, body: StageMove & { applicationIds: string[] }) =>
    api.post<BulkMoveResult>(`/companies/${companyId}/applications/stage-transitions/bulk`, body),

  // Private recruiter notes
  notes: (companyId: string, applicationId: string) => api.get<Note[]>(`${companyApplication(companyId, applicationId)}/notes`),
  addNote: (companyId: string, applicationId: string, body: string, idempotencyKey = newIdempotencyKey()) =>
    api.post<Note>(`${companyApplication(companyId, applicationId)}/notes`, { body }, { idempotencyKey }),
  editNote: (companyId: string, applicationId: string, noteId: string, body: string) =>
    api.patch<Note>(`${companyApplication(companyId, applicationId)}/notes/${noteId}`, { body }),
  deleteNote: (companyId: string, applicationId: string, noteId: string) =>
    api.delete(`${companyApplication(companyId, applicationId)}/notes/${noteId}`),
};

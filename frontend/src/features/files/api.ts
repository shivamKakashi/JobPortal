import { api, newIdempotencyKey } from '@/lib/api/client';
import type { FileInfo, FilePurpose, SignedLink, UploadTicket } from './types';

/** File endpoints (PRD §8.7). */
export const filesApi = {
  startUpload: (body: { purpose: FilePurpose; filename: string; contentType: string; sizeBytes: number }, idempotencyKey = newIdempotencyKey()) =>
    api.post<UploadTicket>('/files/uploads', body, { idempotencyKey }),
  complete: (fileId: string) => api.post(`/files/${fileId}/complete`),
  get: (fileId: string) => api.get<FileInfo>(`/files/${fileId}`),
  downloadLink: (fileId: string, inline = false) =>
    api.get<SignedLink>(`/files/${fileId}/download`, inline ? { query: { disposition: 'inline' } } : {}),
};

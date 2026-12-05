import type { Skill } from '@/features/catalog/types';
import { api, newIdempotencyKey } from '@/lib/api/client';
import type { CollectionKind, CollectionRecord, Completion, ParsedResume, Preferences, Resume, StudentProfile, StudentProfileUpdate } from './types';

const me = '/students/me';

/** The signed-in student's own profile (PRD §8.5–8.6). */
export const studentProfileApi = {
  profile: () => api.get<StudentProfile>(`${me}/profile`),
  updateProfile: (body: StudentProfileUpdate, etag: string | null) => api.patch<StudentProfile>(`${me}/profile`, body, { ifMatch: etag }),
  completion: () => api.get<Completion>(`${me}/profile/completion`),

  // Education, experience, projects, certifications
  collection: <T extends CollectionRecord>(kind: CollectionKind) => api.get<T[]>(`${me}/${kind}`),
  addRecord: (kind: CollectionKind, body: Record<string, unknown>, idempotencyKey = newIdempotencyKey()) =>
    api.post(`${me}/${kind}`, body, { idempotencyKey }),
  updateRecord: (kind: CollectionKind, id: string, body: Record<string, unknown>) => api.patch(`${me}/${kind}/${id}`, body),
  deleteRecord: (kind: CollectionKind, id: string) => api.delete(`${me}/${kind}/${id}`),

  skills: () => api.get<Skill[]>(`${me}/skills`),
  saveSkills: (skillIds: string[], etag: string | null) => api.put<Skill[]>(`${me}/skills`, { skillIds }, { ifMatch: etag }),

  resumes: () => api.get<Resume[]>(`${me}/resumes`),
  addResume: (body: { fileId: string; label?: string }, idempotencyKey = newIdempotencyKey()) =>
    api.post<Resume>(`${me}/resumes`, body, { idempotencyKey }),
  makeResumeCurrent: (resumeId: string) => api.put(`${me}/resumes/${resumeId}/current`),
  deleteResume: (resumeId: string) => api.delete(`${me}/resumes/${resumeId}`),
  parsedResume: (resumeId: string) => api.get<ParsedResume>(`${me}/resumes/${resumeId}/parsed`),

  preferences: () => api.get<Preferences>(`${me}/preferences`),
  savePreferences: (body: Preferences, etag: string | null) => api.put<Preferences>(`${me}/preferences`, body, { ifMatch: etag }),
};

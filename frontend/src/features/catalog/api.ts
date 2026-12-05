import { api } from '@/lib/api/client';
import type { Query } from '@/lib/api/types';
import type { Program, Skill } from './types';

/** Read-only catalog endpoints. HiLabs edits them through features/admin/api.ts. */
export const catalogApi = {
  programs: () => api.get<Program[]>('/programs'),
  skills: (query: Query = {}) => api.get<Skill[]>('/skills', { query }),
};

'use client';

import { useQuery } from '@tanstack/react-query';
import { useSignedIn } from '@/features/auth/components/auth-provider';
import { usePagedQuery } from '@/lib/query/paged';
import { catalogApi } from './api';

export const catalogKeys = {
  all: ['catalog'] as const,
  programs: ['catalog', 'programs'] as const,
  skills: ['catalog', 'skills'] as const,
  skillSearch: (query: string, limit: number) => ['catalog', 'skills', 'search', query, limit] as const,
  skillPages: (filters: object) => ['catalog', 'skills', 'pages', filters] as const,
};

/** GET /programs */
export function usePrograms() {
  return useQuery({ queryKey: catalogKeys.programs, queryFn: () => catalogApi.programs(), enabled: useSignedIn() });
}

/** GET /skills?query= for typeaheads. Pass enabled=false until the picker opens. */
export function useSkillSearch(query: string, { limit = 20, enabled = true }: { limit?: number; enabled?: boolean } = {}) {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: catalogKeys.skillSearch(query, limit),
    queryFn: () => catalogApi.skills({ query: query || undefined, limit }),
    enabled: signedIn && enabled,
  });
}

/** GET /skills, cursor-paged, for the admin catalog. */
export function useSkillPages(filters: { query?: string; includeInactive?: boolean; limit?: number }, enabled = true) {
  return usePagedQuery(catalogKeys.skillPages(filters), (cursor) => catalogApi.skills({ ...filters, cursor }), { enabled: useSignedIn() && enabled });
}

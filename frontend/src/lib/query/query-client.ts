import { QueryClient } from '@tanstack/react-query';
import { isApiError } from '@/lib/api/errors';

/**
 * One cache for all server data. Defaults:
 * - data counts as fresh for 15 s, so moving between screens does not refetch at once;
 * - no refetch on window focus;
 * - a 4xx is never retried (the answer will not change); network and 5xx errors retry once;
 * - mutations are never retried automatically (creating twice is worse than failing once).
 */
export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        refetchOnWindowFocus: false,
        retry: (count, err) => count < 2 && !(isApiError(err) && err.status >= 400 && err.status < 500),
      },
      mutations: { retry: false },
    },
  });
}

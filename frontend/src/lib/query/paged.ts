'use client';

import { useInfiniteQuery, type QueryKey } from '@tanstack/react-query';
import type { ApiResult } from '@/lib/api/types';

/**
 * Cursor-paged list (PRD §6.6) for the feature queries.ts files: "Load more" calls fetchNextPage()
 * and `items` holds every page loaded so far.
 */
export function usePagedQuery<T>(
  queryKey: QueryKey,
  fetchPage: (cursor: string | undefined) => Promise<ApiResult<T[]>>,
  options: { enabled?: boolean } = {},
) {
  const q = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => fetchPage(pageParam ?? undefined),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: options.enabled ?? true,
  });
  return { ...q, items: q.data?.pages.flatMap((p) => p.data) ?? [] };
}

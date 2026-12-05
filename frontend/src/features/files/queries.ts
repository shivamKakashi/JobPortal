'use client';

import { useQuery } from '@tanstack/react-query';
import { filesApi } from './api';

export const fileKeys = {
  all: ['files'] as const,
  url: (fileId: string | null | undefined) => ['files', 'url', fileId] as const,
};

/** GET /files/{id}/download for images shown on the page. Signed URLs live 5 minutes; cache them a little less. */
export function useFileUrl(fileId: string | null | undefined) {
  return useQuery({
    queryKey: fileKeys.url(fileId),
    queryFn: () => filesApi.downloadLink(fileId!).then((r) => r.data.url),
    enabled: !!fileId,
    staleTime: 4 * 60_000,
    retry: false,
  });
}

'use client';

import { Avatar } from '@/components/ui/avatar';
import { cn } from '@/lib/utils/cn';
import { useFileUrl } from '../queries';

/** A stored photo, or initials while there is none. */
export function FileAvatar({ fileId, name, size = 'lg', className }: { fileId: string | null | undefined; name: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const { data: url } = useFileUrl(fileId);
  const s = { sm: 'size-8', md: 'size-10', lg: 'size-16' }[size];
  if (!url) return <Avatar name={name} size={size} className={className} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={name} className={cn('shrink-0 rounded-sm object-cover', s, className)} />;
}

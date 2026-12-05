'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LogOut, Settings, User } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { routes } from '@/config/routes';
import { useSession } from '@/features/auth/components/auth-provider';
import { roleLabel } from '@/features/auth/home-route';
import { useMyRecruiterProfile } from '@/features/companies/queries';
import { FileAvatar } from '@/features/files/components/file-avatar';
import { useStudentProfile } from '@/features/student-profile/queries';

/** Top-bar account menu. Passed into AppShell's `actions`. */
export function UserMenu() {
  const { me, logout } = useSession();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // Same query keys as the profile pages, so a new photo shows here as soon as it is saved.
  const student = useStudentProfile(me?.role === 'STUDENT');
  const recruiter = useMyRecruiterProfile(me?.role === 'COMPANY_USER');
  const photoId = student.data?.data.profilePhotoFileId ?? recruiter.data?.data.photoFileId;

  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  if (!me) return null;
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-2.5 rounded-md py-1 pr-1 pl-1 hover:bg-paper sm:pr-2">
        <FileAvatar fileId={photoId} name={me.name} size="sm" />
        <span className="hidden text-left sm:block">
          <span className="block text-sm leading-tight font-medium text-ink">{me.name}</span>
          <span className="block text-xs leading-tight text-muted">{roleLabel[me.role]}</span>
        </span>
        <ChevronDown className="hidden size-4 text-muted sm:block" />
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-64 rounded-lg border border-line bg-white py-1 shadow-xl">
          <div className="border-b border-line px-4 py-3">
            <div className="truncate text-sm font-medium">{me.name}</div>
            <div className="truncate text-xs text-muted">{me.email}</div>
            {me.emailDomainStatus && (
              <Badge tone={me.emailDomainStatus === 'COMPANY_DOMAIN' ? 'blue' : 'neutral'} className="mt-2">
                {me.emailDomainStatus === 'COMPANY_DOMAIN' ? 'Company domain' : 'Personal email'}
              </Badge>
            )}
          </div>
          {me.role === 'STUDENT' && (
            <Link href={routes.student.profile} className="flex items-center gap-2 px-4 py-2 text-sm hover:bg-paper" onClick={() => setOpen(false)}>
              <User className="size-4 text-muted" /> My profile
            </Link>
          )}
          <Link href={routes.settings} className="flex items-center gap-2 px-4 py-2 text-sm hover:bg-paper" onClick={() => setOpen(false)}>
            <Settings className="size-4 text-muted" /> Account settings
          </Link>
          <button onClick={() => logout()} className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-danger hover:bg-danger-50">
            <LogOut className="size-4" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

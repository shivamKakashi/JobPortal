'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { PageLoader } from '@/components/ui/spinner';
import { routes } from '@/config/routes';
import { homeFor } from '../home-route';
import type { Role } from '../types';
import { useSession } from './auth-provider';

/**
 * Shows its children only to the listed roles (all signed-in users when `allow` is left out).
 * Signed-out visitors go to sign-in and come back afterwards; the wrong role goes to its own home.
 * The API still enforces every permission; this only keeps people out of screens they cannot use.
 */
export function RoleGate({ allow, children }: { allow?: Role[]; children: ReactNode }) {
  const { status, me } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const allowed = !!me && (!allow || allow.includes(me.role));

  useEffect(() => {
    if (status === 'signed-out') router.replace(routes.auth.signInThenReturn(pathname));
    else if (status === 'signed-in' && me && !allowed) router.replace(homeFor(me));
  }, [status, me, allowed, router, pathname]);

  // Children are not rendered until the role is confirmed, so their queries never run signed out.
  if (status !== 'signed-in' || !allowed) return <PageLoader label="Opening HiLabs Careers…" />;
  return <>{children}</>;
}

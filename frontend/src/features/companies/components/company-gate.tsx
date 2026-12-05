'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { PageLoader } from '@/components/ui/spinner';
import { useSession } from '@/features/auth/components/auth-provider';
import { homeFor } from '@/features/auth/home-route';

/**
 * Inside /company/[companyId]: shows its children only to an active member of that company.
 * Anyone else goes to their own home. Used under RoleGate, which has already checked the role.
 */
export function CompanyGate({ children }: { children: ReactNode }) {
  const { companyId } = useParams<{ companyId: string }>();
  const { me } = useSession();
  const router = useRouter();
  const member = !!me?.memberships?.some((m) => m.companyId === companyId && m.status === 'ACTIVE');

  useEffect(() => {
    if (me && !member) router.replace(homeFor(me));
  }, [me, member, router]);

  if (!member) return <PageLoader label="Opening HiLabs Careers…" />;
  return <>{children}</>;
}

'use client';

import { useParams } from 'next/navigation';
import { useSession } from './components/auth-provider';

/**
 * The company a company user is working in: the one in the URL, or, on shared pages such as
 * /notifications and /settings, their first active company. Undefined for everyone else.
 */
export function useCurrentCompanyId(): string | undefined {
  const params = useParams<{ companyId?: string }>();
  const { me } = useSession();
  if (me?.role !== 'COMPANY_USER') return undefined;
  return params.companyId ?? me.memberships?.find((m) => m.status === 'ACTIVE')?.companyId;
}

'use client';

import { useParams } from 'next/navigation';
import { routes } from '@/config/routes';
import { useSession } from '@/features/auth/components/auth-provider';
import { useCompanyRecord } from '../queries';

/** The company in the URL, the caller's role in it, and the company record (with ETag). */
export function useCompany() {
  const { companyId } = useParams<{ companyId: string }>();
  const { me } = useSession();
  const membership = me?.memberships?.find((m) => m.companyId === companyId);
  const company = useCompanyRecord(companyId);
  return {
    companyId,
    company,
    isAdmin: membership?.role === 'COMPANY_ADMIN',
    isActive: (company.data?.data.status ?? membership?.companyStatus) === 'ACTIVE',
    /** Kept for links inside the workspace; prefer routes.company.*(companyId). */
    base: routes.company.overview(companyId),
  };
}

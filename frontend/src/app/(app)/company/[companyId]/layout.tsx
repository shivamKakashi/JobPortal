import type { ReactNode } from 'react';
import { CompanyGate } from '@/features/companies/components/company-gate';

/** Requires an active membership of the company in the URL. */
export default function CompanyLayout({ children }: { children: ReactNode }) {
  return <CompanyGate>{children}</CompanyGate>;
}

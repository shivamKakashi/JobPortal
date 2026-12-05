import type { Metadata } from 'next';
import { CompanyOverviewScreen } from '@/features/companies/components/company-overview-screen';

export const metadata: Metadata = { title: 'Company overview' };

export default function Page() {
  return <CompanyOverviewScreen />;
}

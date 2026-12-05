import type { Metadata } from 'next';
import { CompanyJobsScreen } from '@/features/jobs/components/company-jobs-screen';

export const metadata: Metadata = { title: 'Jobs' };

export default function Page() {
  return <CompanyJobsScreen />;
}

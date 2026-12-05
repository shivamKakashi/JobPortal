import type { Metadata } from 'next';
import { CompanyJobScreen } from '@/features/jobs/components/company-job-screen';

export const metadata: Metadata = { title: 'Job' };

export default function Page() {
  return <CompanyJobScreen />;
}

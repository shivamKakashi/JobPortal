import type { Metadata } from 'next';
import { JobDetailScreen } from '@/features/jobs/components/job-detail-screen';

export const metadata: Metadata = { title: 'Job' };

export default function Page() {
  return <JobDetailScreen />;
}

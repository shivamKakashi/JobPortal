import type { Metadata } from 'next';
import { DiscoverJobsScreen } from '@/features/jobs/components/discover-jobs-screen';

export const metadata: Metadata = { title: 'Jobs' };

export default function Page() {
  return <DiscoverJobsScreen />;
}

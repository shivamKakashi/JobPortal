import type { Metadata } from 'next';
import { NewJobScreen } from '@/features/jobs/components/new-job-screen';

export const metadata: Metadata = { title: 'New job' };

export default function Page() {
  return <NewJobScreen />;
}

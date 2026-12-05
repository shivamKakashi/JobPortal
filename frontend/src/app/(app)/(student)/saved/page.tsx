import type { Metadata } from 'next';
import { SavedJobsScreen } from '@/features/jobs/components/saved-jobs-screen';

export const metadata: Metadata = { title: 'Saved jobs' };

export default function Page() {
  return <SavedJobsScreen />;
}

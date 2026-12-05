import type { Metadata } from 'next';
import { CandidateScreen } from '@/features/applications/components/candidate-screen';

export const metadata: Metadata = { title: 'Candidate' };

export default function Page() {
  return <CandidateScreen />;
}

import type { Metadata } from 'next';
import { LearnerImportsScreen } from '@/features/admin/components/learner-imports-screen';

export const metadata: Metadata = { title: 'Import learners' };

export default function Page() {
  return <LearnerImportsScreen />;
}

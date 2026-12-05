import type { Metadata } from 'next';
import { StudentInterviewsScreen } from '@/features/applications/components/student-interviews-screen';

export const metadata: Metadata = { title: 'Interviews' };

export default function Page() {
  return <StudentInterviewsScreen />;
}

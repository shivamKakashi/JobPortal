import type { Metadata } from 'next';
import { StudentDirectoryScreen } from '@/features/admin/components/student-directory-screen';

export const metadata: Metadata = { title: 'Student directory' };

export default function Page() {
  return <StudentDirectoryScreen />;
}

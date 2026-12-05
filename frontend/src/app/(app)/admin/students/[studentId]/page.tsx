import type { Metadata } from 'next';
import { AdminStudentScreen } from '@/features/admin/components/admin-student-screen';

export const metadata: Metadata = { title: 'Student profile' };

export default function Page() {
  return <AdminStudentScreen />;
}

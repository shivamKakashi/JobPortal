import type { Metadata } from 'next';
import { StudentDashboardScreen } from '@/features/student-profile/components/student-dashboard-screen';

export const metadata: Metadata = { title: 'Dashboard' };

export default function Page() {
  return <StudentDashboardScreen />;
}

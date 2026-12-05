import type { Metadata } from 'next';
import { AdminOverviewScreen } from '@/features/admin/components/admin-overview-screen';

export const metadata: Metadata = { title: 'Overview' };

export default function Page() {
  return <AdminOverviewScreen />;
}

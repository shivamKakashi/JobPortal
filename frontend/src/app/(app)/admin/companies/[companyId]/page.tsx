import type { Metadata } from 'next';
import { AdminCompanyScreen } from '@/features/admin/components/admin-company-screen';

export const metadata: Metadata = { title: 'Company' };

export default function Page() {
  return <AdminCompanyScreen />;
}

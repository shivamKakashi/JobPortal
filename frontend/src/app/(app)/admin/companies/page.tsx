import type { Metadata } from 'next';
import { AdminCompaniesScreen } from '@/features/admin/components/admin-companies-screen';

export const metadata: Metadata = { title: 'Companies' };

export default function Page() {
  return <AdminCompaniesScreen />;
}

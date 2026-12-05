import type { Metadata } from 'next';
import { NewCompanyScreen } from '@/features/admin/components/new-company-screen';

export const metadata: Metadata = { title: 'New company' };

export default function Page() {
  return <NewCompanyScreen />;
}

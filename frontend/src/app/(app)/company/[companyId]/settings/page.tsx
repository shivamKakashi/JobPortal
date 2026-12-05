import type { Metadata } from 'next';
import { CompanySettingsScreen } from '@/features/companies/components/company-settings-screen';

export const metadata: Metadata = { title: 'Company settings' };

export default function Page() {
  return <CompanySettingsScreen />;
}

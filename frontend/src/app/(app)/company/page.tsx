import type { Metadata } from 'next';
import { CompanyPickerScreen } from '@/features/companies/components/company-picker-screen';

export const metadata: Metadata = { title: 'Company' };

export default function Page() {
  return <CompanyPickerScreen />;
}

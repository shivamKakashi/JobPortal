import type { Metadata } from 'next';
import { CompanyRegistrationScreen } from '@/features/auth/components/company-registration-screen';

export const metadata: Metadata = { title: 'Company registration' };

export default function Page() {
  return <CompanyRegistrationScreen />;
}

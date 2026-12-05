import type { Metadata } from 'next';
import { CompanyInterviewsScreen } from '@/features/applications/components/company-interviews-screen';

export const metadata: Metadata = { title: 'Interview tracking' };

export default function Page() {
  return <CompanyInterviewsScreen />;
}

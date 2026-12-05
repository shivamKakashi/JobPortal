import type { Metadata } from 'next';
import { CompanyApplicantsScreen } from '@/features/applications/components/company-applicants-screen';

export const metadata: Metadata = { title: 'Applicants' };

export default function Page() {
  return <CompanyApplicantsScreen />;
}

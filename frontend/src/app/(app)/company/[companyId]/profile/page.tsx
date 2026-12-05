import type { Metadata } from 'next';
import { RecruiterProfileScreen } from '@/features/companies/components/recruiter-profile-screen';

export const metadata: Metadata = { title: 'My recruiter profile' };

export default function Page() {
  return <RecruiterProfileScreen />;
}

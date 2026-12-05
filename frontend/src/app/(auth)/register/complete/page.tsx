import type { Metadata } from 'next';
import { CompleteRegistrationScreen } from '@/features/auth/components/complete-registration-screen';

export const metadata: Metadata = { title: 'Finish signing up' };

export default function Page() {
  return <CompleteRegistrationScreen />;
}

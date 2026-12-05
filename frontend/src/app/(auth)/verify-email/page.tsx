import type { Metadata } from 'next';
import { VerifyEmailScreen } from '@/features/auth/components/verify-email-screen';

export const metadata: Metadata = { title: 'Verify email' };

export default function Page() {
  return <VerifyEmailScreen />;
}

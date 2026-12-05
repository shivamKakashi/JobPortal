import type { Metadata } from 'next';
import { ForgotPasswordScreen } from '@/features/auth/components/forgot-password-screen';

export const metadata: Metadata = { title: 'Forgot password' };

export default function Page() {
  return <ForgotPasswordScreen />;
}

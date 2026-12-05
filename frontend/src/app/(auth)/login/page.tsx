import type { Metadata } from 'next';
import { SignInScreen } from '@/features/auth/components/sign-in-screen';

export const metadata: Metadata = { title: 'Sign in' };

export default function Page() {
  return <SignInScreen />;
}

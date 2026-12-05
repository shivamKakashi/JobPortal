import type { Metadata } from 'next';
import { RegisterScreen } from '@/features/auth/components/register-screen';

export const metadata: Metadata = { title: 'Student sign-up' };

export default function Page() {
  return <RegisterScreen />;
}

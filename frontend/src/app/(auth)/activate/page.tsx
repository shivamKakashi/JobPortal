import type { Metadata } from 'next';
import { ActivationScreen } from '@/features/auth/components/activation-screen';

export const metadata: Metadata = { title: 'Activate account' };

export default function Page() {
  return <ActivationScreen />;
}

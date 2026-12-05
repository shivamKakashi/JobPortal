import type { Metadata } from 'next';
import { AllowlistScreen } from '@/features/admin/components/allowlist-screen';

export const metadata: Metadata = { title: 'Learner allowlist' };

export default function Page() {
  return <AllowlistScreen />;
}

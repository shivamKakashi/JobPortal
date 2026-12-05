import type { Metadata } from 'next';
import { OverrideScreen } from '@/features/admin/components/override-screen';

export const metadata: Metadata = { title: 'Audited override' };

export default function Page() {
  return <OverrideScreen />;
}

import type { Metadata } from 'next';
import { ApplicationDetailScreen } from '@/features/applications/components/application-detail-screen';

export const metadata: Metadata = { title: 'Application' };

export default function Page() {
  return <ApplicationDetailScreen />;
}

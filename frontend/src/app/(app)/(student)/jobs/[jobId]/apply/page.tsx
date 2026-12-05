import type { Metadata } from 'next';
import { ReviewApplicationScreen } from '@/features/applications/components/review-application-screen';

export const metadata: Metadata = { title: 'Review application' };

export default function Page() {
  return <ReviewApplicationScreen />;
}

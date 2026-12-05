import type { Metadata } from 'next';
import { NotFoundScreen } from '@/features/home/components/not-found-screen';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return <NotFoundScreen />;
}

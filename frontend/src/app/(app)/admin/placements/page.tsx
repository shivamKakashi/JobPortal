import type { Metadata } from 'next';
import { PlacementsScreen } from '@/features/admin/components/placements-screen';

export const metadata: Metadata = { title: 'Placement tracking' };

export default function Page() {
  return <PlacementsScreen />;
}

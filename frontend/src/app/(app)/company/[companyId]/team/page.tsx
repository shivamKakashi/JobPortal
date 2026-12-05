import type { Metadata } from 'next';
import { TeamScreen } from '@/features/companies/components/team-screen';

export const metadata: Metadata = { title: 'Team' };

export default function Page() {
  return <TeamScreen />;
}

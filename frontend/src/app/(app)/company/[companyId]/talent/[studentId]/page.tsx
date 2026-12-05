import type { Metadata } from 'next';
import { TalentProfileScreen } from '@/features/talent/components/talent-profile-screen';

export const metadata: Metadata = { title: 'Student profile' };

export default function Page() {
  return <TalentProfileScreen />;
}

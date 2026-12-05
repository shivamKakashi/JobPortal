import type { Metadata } from 'next';
import { TalentSearchScreen } from '@/features/talent/components/talent-search-screen';

export const metadata: Metadata = { title: 'Talent search' };

export default function Page() {
  return <TalentSearchScreen />;
}

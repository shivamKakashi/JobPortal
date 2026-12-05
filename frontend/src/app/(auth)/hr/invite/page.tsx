import type { Metadata } from 'next';
import { HrInvitationScreen } from '@/features/auth/components/hr-invitation-screen';

export const metadata: Metadata = { title: 'Join your company' };

export default function Page() {
  return <HrInvitationScreen />;
}

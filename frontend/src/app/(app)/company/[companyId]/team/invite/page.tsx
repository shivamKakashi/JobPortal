import type { Metadata } from 'next';
import { InviteRecruiterScreen } from '@/features/companies/components/invite-recruiter-screen';

export const metadata: Metadata = { title: 'Invite recruiter' };

export default function Page() {
  return <InviteRecruiterScreen />;
}

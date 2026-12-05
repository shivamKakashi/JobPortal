import type { Metadata } from 'next';
import { CompanyInvitationsScreen } from '@/features/admin/components/company-invitations-screen';

export const metadata: Metadata = { title: 'Company invitations' };

export default function Page() {
  return <CompanyInvitationsScreen />;
}

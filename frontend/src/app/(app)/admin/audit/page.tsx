import type { Metadata } from 'next';
import { AuditLogScreen } from '@/features/admin/components/audit-log-screen';

export const metadata: Metadata = { title: 'Audit log' };

export default function Page() {
  return <AuditLogScreen />;
}

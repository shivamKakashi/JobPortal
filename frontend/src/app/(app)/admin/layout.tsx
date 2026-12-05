import type { ReactNode } from 'react';
import { RoleGate } from '@/features/auth/components/role-gate';

/** HiLabs staff console. Staff and platform settings check for HiLabs Admin themselves. */
export default function Layout({ children }: { children: ReactNode }) {
  return <RoleGate allow={['MASTER_ADMIN', 'PORTAL_HR']}>{children}</RoleGate>;
}

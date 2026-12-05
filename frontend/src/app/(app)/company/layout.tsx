import type { ReactNode } from 'react';
import { RoleGate } from '@/features/auth/components/role-gate';

/** Company workspace. */
export default function Layout({ children }: { children: ReactNode }) {
  return <RoleGate allow={['COMPANY_USER']}>{children}</RoleGate>;
}

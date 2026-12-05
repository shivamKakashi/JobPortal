import type { ReactNode } from 'react';
import { RoleGate } from '@/features/auth/components/role-gate';

/** Student pages. */
export default function Layout({ children }: { children: ReactNode }) {
  return <RoleGate allow={['STUDENT']}>{children}</RoleGate>;
}

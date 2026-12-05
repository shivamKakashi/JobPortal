import { routes } from '@/config/routes';
import type { Me, Role } from './types';

export const isStaff = (role?: Role) => role === 'MASTER_ADMIN' || role === 'PORTAL_HR';

export const roleLabel: Record<Role, string> = {
  STUDENT: 'Student',
  COMPANY_USER: 'Recruiter',
  PORTAL_HR: 'HiLabs HR',
  MASTER_ADMIN: 'HiLabs Admin',
};

/** Where each kind of user lands after signing in. */
export function homeFor(me: Me): string {
  if (me.role === 'STUDENT') return routes.student.dashboard;
  if (isStaff(me.role)) return routes.admin.overview;
  const active = me.memberships?.find((m) => m.status === 'ACTIVE');
  return active ? routes.company.overview(active.companyId) : routes.company.picker;
}

/** A `?next=` value is followed only when it is a path on this site. */
export function safeNext(next: string | null): string | null {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : null;
}

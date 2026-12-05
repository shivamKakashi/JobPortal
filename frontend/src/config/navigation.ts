import {
  BarChart3,
  BookOpen,
  Bookmark,
  Briefcase,
  Building2,
  CalendarCheck,
  ClipboardList,
  FileClock,
  FileUp,
  GraduationCap,
  LayoutDashboard,
  Mail,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  User,
  UserCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { Me } from '@/features/auth/types';
import { routes } from './routes';

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Active only on this exact path, not on the pages below it. */
  exact?: boolean;
  /** Path prefix that marks the item active, when `href` carries a query string. */
  match?: string;
}

/** Who the shell is drawn for. Company users are split by their role in the current company. */
export type ShellRole = 'STUDENT' | 'COMPANY_ADMIN' | 'COMPANY_HR' | 'PORTAL_HR' | 'MASTER_ADMIN';

/** The caption under the HiLabs wordmark (Figma: "CAREERS / STUDENT"). */
export const shellCaption: Record<ShellRole, string> = {
  STUDENT: 'Student',
  COMPANY_ADMIN: 'Company admin',
  COMPANY_HR: 'Company HR',
  PORTAL_HR: 'HiLabs HR',
  MASTER_ADMIN: 'Master admin',
};

/** The sidebar's guidance card text. */
export const shellGuidance: Record<ShellRole, string> = {
  STUDENT: 'Your placement team can help with your profile and applications.',
  COMPANY_ADMIN: 'Your HiLabs contact can help with hiring, recruiters and company details.',
  COMPANY_HR: 'Your HiLabs contact can help with jobs and applicants.',
  PORTAL_HR: 'Questions about learners or companies? Ask the HiLabs admin team.',
  MASTER_ADMIN: 'Platform changes are audited. Record a clear reason with each one.',
};

export function shellRoleFor(me: Me, companyId?: string): ShellRole {
  if (me.role !== 'COMPANY_USER') return me.role;
  const m = me.memberships?.find((x) => x.companyId === companyId && x.status === 'ACTIVE');
  return m?.role === 'COMPANY_ADMIN' ? 'COMPANY_ADMIN' : 'COMPANY_HR';
}

// The menus follow the Figma navigation per role. Items after a Figma list are pages the
// role can use that Figma reaches from elsewhere; they stay at the end of the menu.
const student: NavItem[] = [
  { label: 'Overview', href: routes.student.dashboard, icon: LayoutDashboard },
  { label: 'My profile', href: routes.student.profile, icon: User },
  { label: 'Discover jobs', href: routes.student.jobs, icon: Search },
  { label: 'My applications', href: routes.student.applications, icon: ClipboardList },
  { label: 'Interviews', href: routes.student.interviews, icon: CalendarCheck },
  { label: 'Saved jobs', href: routes.student.saved, icon: Bookmark },
];

const companyAdmin = (c: string): NavItem[] => [
  { label: 'Overview', href: routes.company.overview(c), icon: LayoutDashboard, exact: true },
  { label: 'Company', href: routes.company.settings(c), icon: Building2 },
  { label: 'Recruiters', href: routes.company.team(c), icon: Users },
  { label: 'Jobs', href: routes.company.jobs(c), icon: Briefcase },
  { label: 'Talent search', href: routes.company.talent(c), icon: Search },
  { label: 'Applicants', href: routes.company.applicants(c), icon: ClipboardList },
  { label: 'Interviews', href: routes.company.interviews(c), icon: CalendarCheck },
];

const companyHr = (c: string): NavItem[] => [
  { label: 'Overview', href: routes.company.overview(c), icon: LayoutDashboard, exact: true },
  { label: 'Jobs', href: routes.company.jobs(c), icon: Briefcase },
  { label: 'Talent search', href: routes.company.talent(c), icon: Search },
  { label: 'Applicants', href: routes.company.applicants(c), icon: ClipboardList },
  { label: 'Interviews', href: routes.company.interviews(c), icon: CalendarCheck },
  { label: 'My recruiter profile', href: routes.company.recruiterProfile(c), icon: UserCheck },
];

const portalHr: NavItem[] = [
  { label: 'Overview', href: routes.admin.overview, icon: LayoutDashboard, exact: true },
  { label: 'Students', href: routes.admin.students, icon: GraduationCap },
  { label: 'Placements', href: routes.admin.placements, icon: BarChart3 },
  { label: 'Companies', href: routes.admin.companies, icon: Building2 },
  { label: 'Programmes', href: routes.admin.catalog, icon: BookOpen },
  { label: 'Learner imports', href: routes.admin.importLearners, icon: FileUp },
  { label: 'Company invitations', href: routes.admin.invitations, icon: Mail },
  { label: 'Audit trail', href: routes.admin.audit, icon: FileClock },
];

const masterAdmin: NavItem[] = [
  { label: 'Overview', href: routes.admin.overview, icon: LayoutDashboard, exact: true },
  { label: 'Company approvals', href: routes.admin.companiesWithStatus('IN_REVIEW'), match: routes.admin.companies, icon: Building2 },
  { label: 'HiLabs HR', href: routes.admin.staff, icon: ShieldCheck },
  { label: 'Students', href: routes.admin.students, icon: GraduationCap },
  { label: 'Programmes', href: routes.admin.catalog, icon: BookOpen },
  { label: 'Platform settings', href: routes.admin.settings, icon: SlidersHorizontal },
  { label: 'Audit trail', href: routes.admin.audit, icon: FileClock },
  { label: 'Placements', href: routes.admin.placements, icon: BarChart3 },
  { label: 'Learner imports', href: routes.admin.importLearners, icon: FileUp },
  { label: 'Company invitations', href: routes.admin.invitations, icon: Mail },
];

/** The main menu for this user. Company users see their current company's pages. */
export function navigationFor(me: Me, companyId?: string): NavItem[] {
  switch (shellRoleFor(me, companyId)) {
    case 'STUDENT':
      return student;
    case 'COMPANY_ADMIN':
      return companyId ? companyAdmin(companyId) : [];
    case 'COMPANY_HR':
      return companyId ? companyHr(companyId) : [];
    case 'PORTAL_HR':
      return portalHr;
    case 'MASTER_ADMIN':
      return masterAdmin;
  }
}

/** The first label of the header breadcrumb (Figma: "My workspace / Overview"). */
export function workspaceLabel(me: Me, companyName?: string): string {
  if (me.role === 'STUDENT') return 'My workspace';
  if (me.role === 'COMPANY_USER') return companyName ?? 'Company';
  return me.role === 'PORTAL_HR' ? 'HiLabs HR' : 'Master admin';
}

/** Where the header's search icon goes. */
export function searchHrefFor(me: Me, companyId?: string): string | undefined {
  if (me.role === 'STUDENT') return routes.student.jobs;
  if (me.role === 'COMPANY_USER') return companyId ? routes.company.talent(companyId) : undefined;
  return routes.admin.students;
}

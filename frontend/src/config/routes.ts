/**
 * Every URL in the app. Link with `routes.student.job(id)` instead of typing strings,
 * so a renamed route only changes here.
 *
 * The emailed links (register/complete, verify-email, activate, reset-password, company/register,
 * hr/invite) and the OAuth consent page are also built by the backend (backend/src/modules/email/
 * templates.ts and common/security/oauth-config.ts). Change both sides together.
 */
export const routes = {
  home: '/',
  notifications: '/notifications',
  settings: '/settings',

  auth: {
    signIn: '/login',
    signInThenReturn: (next: string) => `/login?next=${encodeURIComponent(next)}`,
    register: '/register',
    completeRegistration: '/register/complete',
    verifyEmail: '/verify-email',
    activate: '/activate',
    forgotPassword: '/forgot-password',
    resetPassword: '/reset-password',
    companyRegistration: '/company/register',
    hrInvitation: '/hr/invite',
    oauthConsent: '/oauth/consent',
  },

  student: {
    dashboard: '/dashboard',
    jobs: '/jobs',
    job: (jobId: string) => `/jobs/${jobId}`,
    saved: '/saved',
    /** Applications at the Interview stage. Scheduling happens outside the portal. */
    interviews: '/interviews',
    /** Review application page (Figma 2:621), which replaces the old apply dialog. */
    apply: (jobId: string) => `/jobs/${jobId}/apply`,
    applications: '/applications',
    application: (applicationId: string) => `/applications/${applicationId}`,
    profile: '/profile',
    profileTab: (tab: string) => `/profile?tab=${tab}`,
  },

  company: {
    /** Picks a company when the user belongs to more than one, or shows pending memberships. */
    picker: '/company',
    overview: (companyId: string) => `/company/${companyId}`,
    jobs: (companyId: string) => `/company/${companyId}/jobs`,
    newJob: (companyId: string) => `/company/${companyId}/jobs/new`,
    job: (companyId: string, jobId: string) => `/company/${companyId}/jobs/${jobId}`,
    candidate: (companyId: string, applicationId: string) => `/company/${companyId}/applications/${applicationId}`,
    talent: (companyId: string) => `/company/${companyId}/talent`,
    talentProfile: (companyId: string, studentId: string) => `/company/${companyId}/talent/${studentId}`,
    /** Applicants across every job of the company, with stage counts. */
    applicants: (companyId: string) => `/company/${companyId}/applicants`,
    interviews: (companyId: string) => `/company/${companyId}/interviews`,
    team: (companyId: string) => `/company/${companyId}/team`,
    inviteRecruiter: (companyId: string) => `/company/${companyId}/team/invite`,
    /** The signed-in recruiter's own profile in this company. */
    recruiterProfile: (companyId: string) => `/company/${companyId}/profile`,
    settings: (companyId: string) => `/company/${companyId}/settings`,
  },

  admin: {
    overview: '/admin',
    companies: '/admin/companies',
    companiesWithStatus: (status: string) => `/admin/companies?status=${status}`,
    newCompany: '/admin/companies/new',
    company: (companyId: string) => `/admin/companies/${companyId}`,
    invitations: '/admin/invitations',
    /** Student directory (Figma 2:855). */
    students: '/admin/students',
    student: (studentId: string) => `/admin/students/${studentId}`,
    placements: '/admin/placements',
    placement: (applicationId: string) => `/admin/placements?application=${applicationId}`,
    /** Learner imports (Figma 2:927). */
    importLearners: '/admin/learner-imports',
    /** The registration allowlist the imports fill. */
    allowlist: '/admin/allowlist',
    /** Audited override (Figma 2:1025). Prefill with `newOverride(type, id)`. */
    newOverride: (targetType?: string, targetId?: string) =>
      targetType ? `/admin/overrides/new?targetType=${targetType}${targetId ? `&targetId=${targetId}` : ''}` : '/admin/overrides/new',
    catalog: '/admin/catalog',
    audit: '/admin/audit',
    // HiLabs Admin only
    staff: '/admin/staff',
    settings: '/admin/settings',
  },
} as const;

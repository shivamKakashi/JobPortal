import { and, eq, inArray } from 'drizzle-orm';
import { AppError, FieldError } from '../../common/errors/app-error';
import type { Company } from '../../common/security/company-access.service';
import type { Queryable } from '../../db/db.service';
import { companyDomains, companyMemberships, users } from '../../db/schema';

/** PRD §3.4: free-mail domains can never be company domains. */
export const FREE_MAIL_DOMAINS = new Set([
  'gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'yahoo.com', 'yahoo.co.in',
  'yahoo.in', 'ymail.com', 'rediffmail.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me',
  'protonmail.com', 'zoho.com', 'zohomail.in', 'gmx.com', 'mail.com', 'yandex.com', 'tutanota.com',
]);

const DOMAIN_RE = /^(?=.{3,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export function emailDomain(email: string): string {
  return email.split('@')[1]?.toLowerCase() ?? '';
}

/** Lower-cases, de-duplicates and validates company domains; free-mail → 422 EMAIL_DOMAIN_NOT_ALLOWED. */
export function normalizeDomains(domains: string[], field = 'emailDomains'): string[] {
  const out = [...new Set(domains.map((d) => d.trim().toLowerCase().replace(/^@/, '')))];
  const errors: FieldError[] = [];
  out.forEach((d, i) => {
    if (!DOMAIN_RE.test(d)) errors.push({ field: `${field}.${i}`, code: 'INVALID_DOMAIN', message: `${d} is not a domain` });
  });
  if (errors.length) throw AppError.validation(errors);
  const free = out.find((d) => FREE_MAIL_DOMAINS.has(d));
  if (free) throw new AppError('EMAIL_DOMAIN_NOT_ALLOWED', `${free} is a free-mail domain and cannot belong to a company`);
  return out;
}

export async function insertDomains(q: Queryable, companyId: string, domains: string[]): Promise<void> {
  if (domains.length === 0) return;
  const taken = await q.select({ domain: companyDomains.domain }).from(companyDomains).where(inArray(companyDomains.domain, domains));
  if (taken.length) throw new AppError('CONFLICT', `Domain already registered to another company: ${taken.map((t) => t.domain).join(', ')}`);
  await q.insert(companyDomains).values(domains.map((domain) => ({ companyId, domain })));
}

/** User ids of a company's active members, optionally admins only (notification recipients). */
export async function memberIds(q: Queryable, companyId: string, adminsOnly = false): Promise<string[]> {
  const rows = await q
    .select({ userId: companyMemberships.userId })
    .from(companyMemberships)
    .innerJoin(users, eq(users.id, companyMemberships.userId))
    .where(
      and(
        eq(companyMemberships.companyId, companyId),
        eq(companyMemberships.status, 'ACTIVE'),
        eq(users.status, 'ACTIVE'),
        adminsOnly ? eq(companyMemberships.role, 'COMPANY_ADMIN') : undefined,
      ),
    );
  return rows.map((r) => r.userId);
}

export function companyView(c: Company) {
  return {
    companyId: c.id,
    name: c.name,
    website: c.website,
    location: c.location,
    linkedinUrl: c.linkedinUrl,
    gstin: c.gstin,
    description: c.description,
    industry: c.industry,
    sizeRange: c.sizeRange,
    logoFileId: c.logoFileId,
    status: c.status,
    onboardingRoute: c.onboardingRoute,
    preApproved: c.preApproved,
    restrictHrInvitesToDomains: c.restrictHrInvitesToDomains,
    contactRevealStage: c.contactRevealStage,
    talentScope: c.talentScope,
    assignedPortalHrId: c.assignedPortalHrId,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

/** Extra fields only HiLabs staff see. */
export function companyStaffView(c: Company) {
  return {
    ...companyView(c),
    verificationChecklist: c.verificationChecklist,
    verificationNote: c.verificationNote,
    decidedBy: c.decidedBy,
    decidedAt: c.decidedAt,
    decisionReason: c.decisionReason,
    statusReason: c.statusReason,
    createdBy: c.createdBy,
    version: c.version,
  };
}

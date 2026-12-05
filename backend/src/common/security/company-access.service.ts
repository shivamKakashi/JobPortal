import { Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import type { Queryable } from '../../db/db.service';
import { companies, companyMemberships } from '../../db/schema';
import type { Actor } from '../context/request-context';
import { AppError } from '../errors/app-error';

export type Company = typeof companies.$inferSelect;
export type Membership = typeof companyMemberships.$inferSelect;

export interface CompanyAccess {
  company: Company;
  /** Null when the caller is HiLabs staff reading the company. */
  membership: Membership | null;
}

export interface AccessOptions {
  /** Company Admin only. */
  admin?: boolean;
  /** Company must be ACTIVE (publishing, talent search, inviting HR: PRD §3.2). */
  activeCompany?: boolean;
  /** HiLabs staff may read: HiLabs Admin always, HiLabs HR when assigned (PRD §2). */
  staffRead?: boolean;
}

export const isStaff = (actor: Actor) => actor.role === 'MASTER_ADMIN' || actor.role === 'PORTAL_HR';

/**
 * Resolves the caller's access to a company. Non-members get 404 so company ids are not
 * confirmed to outsiders (PRD §6.3); the wrong platform role gets 403.
 */
@Injectable()
export class CompanyAccessService {
  async resolve(q: Queryable, actor: Actor, companyId: string, opts: AccessOptions = {}): Promise<CompanyAccess> {
    if (isStaff(actor)) {
      if (!opts.staffRead) throw new AppError('FORBIDDEN');
      const company = await this.find(q, companyId);
      this.assertStaffCanSee(actor, company);
      return { company, membership: null };
    }
    if (actor.role !== 'COMPANY_USER') throw new AppError('FORBIDDEN');

    const [row] = await q
      .select({ company: companies, membership: companyMemberships })
      .from(companyMemberships)
      .innerJoin(companies, eq(companies.id, companyMemberships.companyId))
      .where(
        and(
          eq(companyMemberships.companyId, companyId),
          eq(companyMemberships.userId, actor.userId),
          eq(companyMemberships.status, 'ACTIVE'),
        ),
      )
      .limit(1);
    if (!row) throw new AppError('NOT_FOUND', 'Company not found');
    if (opts.admin && row.membership.role !== 'COMPANY_ADMIN') {
      throw new AppError('FORBIDDEN', 'Company Admin only');
    }
    if (opts.activeCompany && row.company.status !== 'ACTIVE') throw new AppError('COMPANY_NOT_ACTIVE');
    return row;
  }

  /** HiLabs-side company actions: HiLabs Admin always, HiLabs HR only for assigned companies. */
  async forStaff(q: Queryable, actor: Actor, companyId: string, opts: { forUpdate?: boolean } = {}): Promise<Company> {
    if (!isStaff(actor)) throw new AppError('FORBIDDEN');
    const company = await this.find(q, companyId, opts.forUpdate);
    this.assertStaffCanSee(actor, company);
    return company;
  }

  async find(q: Queryable, companyId: string, forUpdate = false): Promise<Company> {
    const query = q.select().from(companies).where(eq(companies.id, companyId)).limit(1);
    const [company] = forUpdate ? await query.for('update') : await query;
    if (!company) throw new AppError('NOT_FOUND', 'Company not found');
    return company;
  }

  private assertStaffCanSee(actor: Actor, company: Company): void {
    if (actor.role === 'PORTAL_HR' && company.assignedPortalHrId !== actor.userId) {
      throw new AppError('NOT_FOUND', 'Company not found');
    }
  }
}

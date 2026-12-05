import { AppError } from '../common/errors/app-error';
import type { ErrorCode } from '../common/errors/error-codes';

interface PgErrorLike {
  code?: string;
  constraint_name?: string;
  constraint?: string;
  detail?: string;
  message?: string;
  cause?: unknown;
}

/** Unique constraints whose violation is a domain conflict rather than a bug. */
const UNIQUE_CONSTRAINT_CODES: Record<string, ErrorCode> = {
  applications_one_open_per_job_key: 'APPLICATION_ALREADY_EXISTS',
  hr_invitations_one_pending_key: 'INVITATION_ALREADY_PENDING',
  company_memberships_company_user_key: 'ALREADY_A_MEMBER',
  skills_normalized_name_key: 'SKILL_ALREADY_EXISTS',
  company_domains_domain_key: 'CONFLICT',
  programs_code_unique: 'CONFLICT',
  job_invitations_job_student_key: 'CONFLICT',
  users_email_unique: 'CONFLICT',
};

const CUSTOM_SQLSTATE: Record<string, ErrorCode> = {
  HL409: 'INVALID_TRANSITION',
  HL410: 'LAST_ADMIN',
  HL403: 'FORBIDDEN',
};

function unwrap(err: unknown): PgErrorLike | undefined {
  // Drizzle wraps driver errors in DrizzleQueryError with the original as `cause`.
  let cur: unknown = err;
  for (let i = 0; i < 3 && cur && typeof cur === 'object'; i++) {
    const e = cur as PgErrorLike;
    if (typeof e.code === 'string' && e.code.length === 5) return e;
    cur = e.cause;
  }
  return undefined;
}

export function translateDbError(err: unknown): unknown {
  if (err instanceof AppError) return err;
  const pg = unwrap(err);
  if (!pg?.code) return err;

  const custom = CUSTOM_SQLSTATE[pg.code];
  if (custom) return new AppError(custom, pg.detail ?? undefined);

  if (pg.code === '23505') {
    const name = pg.constraint_name ?? pg.constraint ?? '';
    return new AppError(UNIQUE_CONSTRAINT_CODES[name] ?? 'CONFLICT', 'A record with these values already exists');
  }
  if (pg.code === '23514') {
    // Check constraints: date ranges are the user-facing ones.
    const name = pg.constraint_name ?? pg.constraint ?? '';
    if (name.endsWith('date_range')) return new AppError('INVALID_DATE_RANGE');
    return AppError.validation([{ field: '(body)', code: 'CONSTRAINT', message: name || 'Constraint failed' }]);
  }
  if (pg.code === '40001' || pg.code === '40P01') {
    return new AppError('CONFLICT', 'Concurrent update, please retry');
  }
  return err;
}

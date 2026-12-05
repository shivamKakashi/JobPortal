import type { FieldError } from './types';

/** RFC 9457 problem returned by the API. The UI switches on `code`, never on `detail` (PRD §9). */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    public readonly detail: string,
    public readonly errors: FieldError[] = [],
    public readonly body: Record<string, unknown> = {},
  ) {
    super(detail || code);
    this.name = 'ApiError';
  }

  is(code: string): boolean {
    return this.code === code;
  }

  /** The message for one form field (or any nested field under it). */
  fieldError(field: string): string | undefined {
    return this.errors.find((e) => e.field === field || e.field.startsWith(`${field}.`))?.message;
  }

  /** Field errors keyed by field name, ready for a form. */
  fieldMap(): Record<string, string> {
    return Object.fromEntries(this.errors.map((e) => [e.field, e.message]));
  }
}

export function isApiError(error: unknown, code?: string): error is ApiError {
  return error instanceof ApiError && (code === undefined || error.code === code);
}

/** A readable message for any thrown value. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'VALIDATION_ERROR' && err.errors.length) {
      return err.errors.map((e) => (e.field ? `${humanField(e.field)}: ${e.message}` : e.message)).join(' · ');
    }
    return ERROR_TEXT[err.code] ?? err.detail;
  }
  return err instanceof Error ? err.message : 'Something went wrong.';
}

function humanField(field: string) {
  return field.replace(/([A-Z])/g, ' $1').replace(/\./g, ' › ').replace(/^./, (c) => c.toUpperCase());
}

/** Friendlier wording for the PRD §9 error registry. */
const ERROR_TEXT: Record<string, string> = {
  INVALID_CREDENTIALS: 'That email and password do not match.',
  ACCOUNT_LOCKED: 'Too many failed sign-ins. Your account is locked for 15 minutes.',
  EMAIL_NOT_VERIFIED: 'Verify your email first. Check your inbox for the link.',
  LINK_EXPIRED: 'This link has expired, was already used, or was revoked. Ask for a new one.',
  ETAG_MISMATCH: 'Someone changed this since you opened it. Reload and try again.',
  IF_MATCH_REQUIRED: 'This page is out of date. Reload and try again.',
  COMPANY_NOT_ACTIVE: 'Your company is not active yet, so this is not available.',
  FILE_SCAN_PENDING: 'The file is still being checked. Try again in a few seconds.',
  FILE_REJECTED: 'The file was rejected (wrong type, too large, or failed the virus scan).',
  APPLICATION_ALREADY_EXISTS: 'You already have an application for this job.',
  JOB_NOT_OPEN: 'This job is not open for applications.',
  JOB_DEADLINE_PASSED: 'The application deadline has passed.',
  RESUME_IN_USE: 'This resume is current or attached to an application. Make another resume current first.',
  LAST_ADMIN: 'The company must keep at least one active admin.',
  REFRESH_TOKEN_REUSED: 'Your session was signed out for safety. Please sign in again.',
};

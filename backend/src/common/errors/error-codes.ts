/**
 * Error code registry (PRD v3 §9). One code means one thing everywhere;
 * the frontend switches on `code`, never on `detail`.
 */
export const ERROR_CODES = {
  MALFORMED_REQUEST: { status: 400, title: 'Body is not valid JSON' },
  INVALID_CURSOR: { status: 400, title: 'Cursor tampered or expired' },
  IDEMPOTENCY_KEY_REQUIRED: { status: 400, title: 'Idempotency-Key header is required' },

  UNAUTHENTICATED: { status: 401, title: 'Not signed in' },
  INVALID_CREDENTIALS: { status: 401, title: 'Wrong email or password' },
  REFRESH_TOKEN_EXPIRED: { status: 401, title: 'Session expired' },
  REFRESH_TOKEN_REUSED: { status: 401, title: 'Session revoked' },

  FORBIDDEN: { status: 403, title: 'Not allowed' },
  EMAIL_NOT_VERIFIED: { status: 403, title: 'Account not verified yet' },
  COMPANY_NOT_ACTIVE: { status: 403, title: 'Company is not active' },

  NOT_FOUND: { status: 404, title: 'Not found' },
  JOB_NOT_FOUND: { status: 404, title: 'Job not found' },
  APPLICATION_NOT_FOUND: { status: 404, title: 'Application not found' },

  ALLOWLIST_UNAVAILABLE: { status: 409, title: 'Allowlist entry claimed or revoked' },
  INVITATION_ALREADY_PENDING: { status: 409, title: 'Email already has an open invitation' },
  ALREADY_A_MEMBER: { status: 409, title: 'Invitee already in this company' },
  LAST_ADMIN: { status: 409, title: 'Would leave the company with no active admin' },
  INVALID_TRANSITION: { status: 409, title: 'State does not allow this action' },
  APPLICATION_ALREADY_EXISTS: { status: 409, title: 'Application already exists' },
  JOB_NOT_OPEN: { status: 409, title: 'Job is not open' },
  FILE_SCAN_PENDING: { status: 409, title: 'File is still being scanned' },
  RESUME_IN_USE: { status: 409, title: 'Resume is in use' },
  SKILL_ALREADY_EXISTS: { status: 409, title: 'Skill already exists' },
  IDEMPOTENCY_IN_PROGRESS: { status: 409, title: 'Request with this key is still running' },
  REAPPLY_COOLDOWN: { status: 409, title: 'Reapply cooldown has not passed' },
  CONFLICT: { status: 409, title: 'Conflicts with current state' },

  LINK_EXPIRED: { status: 410, title: 'Link expired, used or revoked' },

  ETAG_MISMATCH: { status: 412, title: 'Resource changed since it was read' },

  VALIDATION_ERROR: { status: 422, title: 'Validation failed' },
  INVALID_DATE_RANGE: { status: 422, title: 'Invalid date range' },
  PROFILE_INCOMPLETE: { status: 422, title: 'Profile below apply threshold' },
  JOB_DEADLINE_PASSED: { status: 422, title: 'Application deadline has passed' },
  FILE_REJECTED: { status: 422, title: 'File rejected' },
  FILE_PURPOSE_MISMATCH: { status: 422, title: 'File uploaded for another purpose' },
  EMAIL_DOMAIN_NOT_ALLOWED: { status: 422, title: 'Email domain not allowed' },
  IDEMPOTENCY_KEY_REUSED: { status: 422, title: 'Idempotency-Key reused with a different request' },

  ACCOUNT_LOCKED: { status: 423, title: 'Account temporarily locked' },
  IF_MATCH_REQUIRED: { status: 428, title: 'If-Match header is required' },
  RATE_LIMIT_EXCEEDED: { status: 429, title: 'Too many requests' },

  INTERNAL_ERROR: { status: 500, title: 'Something went wrong' },
  SERVICE_UNAVAILABLE: { status: 503, title: 'Service unavailable' },
} as const satisfies Record<string, { status: number; title: string }>;

export type ErrorCode = keyof typeof ERROR_CODES;

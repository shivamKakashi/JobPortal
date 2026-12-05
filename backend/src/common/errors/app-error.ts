import { ERROR_CODES, ErrorCode } from './error-codes';

export interface FieldError {
  field: string;
  code: string;
  message: string;
}

/**
 * Throw this from anywhere; the problem-details filter renders it as RFC 9457.
 * `extras` are merged into the problem body (e.g. `missingSections`, `availableFrom`).
 */
export class AppError extends Error {
  readonly status: number;

  constructor(
    readonly code: ErrorCode,
    readonly detail?: string,
    readonly extras?: Record<string, unknown>,
    readonly errors?: FieldError[],
    readonly headers?: Record<string, string>,
  ) {
    super(detail ?? ERROR_CODES[code].title);
    this.status = ERROR_CODES[code].status;
  }

  static validation(errors: FieldError[], detail = 'One or more fields are invalid'): AppError {
    return new AppError('VALIDATION_ERROR', detail, undefined, errors);
  }
}

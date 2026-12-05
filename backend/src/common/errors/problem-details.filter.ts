import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { requestContext } from '../context/request-context';
import { AppError } from './app-error';
import { ERROR_CODES, ErrorCode } from './error-codes';

const STATUS_TO_CODE: Record<number, ErrorCode> = {
  400: 'MALFORMED_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  422: 'VALIDATION_ERROR',
  429: 'RATE_LIMIT_EXCEEDED',
};

/** Renders every error as application/problem+json (RFC 9457, PRD §6.2). */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const requestId = requestContext.get()?.requestId ?? 'unknown';
    const appError = this.toAppError(exception);

    if (appError.status >= 500) {
      this.logger.error(`[${requestId}] ${(exception as Error)?.stack ?? String(exception)}`);
    }

    const body: Record<string, unknown> = {
      type: `https://docs.hilabs.in/errors/${appError.code.toLowerCase().replace(/_/g, '-')}`,
      title: ERROR_CODES[appError.code].title,
      status: appError.status,
      code: appError.code,
      detail:
        appError.status >= 500
          ? ERROR_CODES.INTERNAL_ERROR.title
          : (appError.detail ?? ERROR_CODES[appError.code].title),
      requestId,
      ...(appError.extras ?? {}),
    };
    if (appError.errors?.length) body.errors = appError.errors;

    if (res.headersSent) return;
    for (const [k, v] of Object.entries(appError.headers ?? {})) res.setHeader(k, v);
    res.status(appError.status).type('application/problem+json').send(JSON.stringify(body));
  }

  private toAppError(exception: unknown): AppError {
    if (exception instanceof AppError) return exception;
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const code = STATUS_TO_CODE[status] ?? (status >= 500 ? 'INTERNAL_ERROR' : 'CONFLICT');
      return new AppError(code, status === 404 ? 'Route not found' : undefined);
    }
    return new AppError('INTERNAL_ERROR');
  }
}

import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { requestContext } from '../context/request-context';

/**
 * JSON parsing is registered here (Nest's built-in parser is disabled) so a bad body
 * becomes a 400 MALFORMED_REQUEST problem instead of an Express HTML error.
 */
export function registerBodyParser(app: Express): void {
  app.use(express.json({ limit: '1mb', strict: true, type: ['application/json', 'application/*+json'] }));
  // The OAuth token endpoint takes form-encoded bodies (RFC 6749 §4.1.3).
  app.use('/api/v1/oauth/token', express.urlencoded({ extended: false, limit: '16kb' }));
  app.use((err: { type?: string } | undefined, _req: Request, res: Response, next: NextFunction) => {
    if (!err) return next();
    const tooLarge = err.type === 'entity.too.large';
    const status = tooLarge ? 422 : 400;
    res
      .status(status)
      .type('application/problem+json')
      .send(
        JSON.stringify({
          type: `https://docs.hilabs.in/errors/${tooLarge ? 'validation-error' : 'malformed-request'}`,
          title: tooLarge ? 'Validation failed' : 'Body is not valid JSON',
          status,
          code: tooLarge ? 'VALIDATION_ERROR' : 'MALFORMED_REQUEST',
          detail: tooLarge ? 'Request body is larger than 1 MB' : 'Request body could not be parsed as JSON',
          requestId: requestContext.get()?.requestId,
        }),
      );
  });
}

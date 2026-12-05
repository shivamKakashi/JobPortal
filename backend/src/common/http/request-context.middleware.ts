import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { requestContext } from '../context/request-context';

const REQUEST_ID_RE = /^[A-Za-z0-9._-]{8,128}$/;

export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('x-request-id');
  const requestId = incoming && REQUEST_ID_RE.test(incoming) ? incoming : randomUUID();
  res.setHeader('X-Request-Id', requestId);
  requestContext.run(
    { requestId, ip: req.ip ?? 'unknown', userAgent: req.header('user-agent')?.slice(0, 512) ?? '' },
    () => next(),
  );
}

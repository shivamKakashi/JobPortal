import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AppError } from '../errors/app-error';

/**
 * Strong ETags for versioned resources (PRD §6.5). The tag encodes the row version;
 * services compare it inside `UPDATE ... WHERE version = $expected`.
 */
export function etagFor(id: string, version: number): string {
  return `"${id}.${version}"`;
}

export function setEtag(res: Response, id: string, version: number): void {
  res.setHeader('ETag', etagFor(id, version));
}

/** Parses If-Match into the expected version. Missing → 428, other resource or garbled → 412. */
export function parseIfMatch(header: string | undefined, id: string): number {
  if (!header) throw new AppError('IF_MATCH_REQUIRED');
  const match = /^"([^"]+)\.(\d+)"$/.exec(header.trim());
  if (!match || match[1] !== id) throw new AppError('ETAG_MISMATCH');
  return Number(match[2]);
}

/** Raw If-Match header; pair with parseIfMatch once the resource id is known. */
export const IfMatch = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest<Request>().header('if-match');
});

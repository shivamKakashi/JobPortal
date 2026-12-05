import { applyDecorators, createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { ApiExtension } from '@nestjs/swagger';
import type { Request } from 'express';
import type { Actor, PlatformRole } from '../context/request-context';
import { AppError } from '../errors/app-error';
import { PUBLIC_EXTENSION } from '../http/openapi';

export const IS_PUBLIC = 'auth:isPublic';
export const ROLES = 'auth:roles';
export const ALLOW_API_TOKEN = 'auth:allowApiToken';
/** Raw personal access tokens start with this, so they are easy to spot and to tell from JWTs. */
export const API_TOKEN_PREFIX = 'hlc_pat_';

/** Route needs no access token. */
export const Public = () => applyDecorators(SetMetadata(IS_PUBLIC, true), ApiExtension(PUBLIC_EXTENSION, true));

/** Route is limited to these platform roles (users.role). */
export const Roles = (...roles: PlatformRole[]) => SetMetadata(ROLES, roles);

/** Route also accepts a personal access token (api_tokens). Every other route refuses them. */
export const AllowApiToken = () => SetMetadata(ALLOW_API_TOKEN, true);

export type AuthedRequest = Request & { actor?: Actor };

/** The signed-in user. Throws 401 if used on a public route without a token. */
export const CurrentActor = createParamDecorator((_: unknown, ctx: ExecutionContext): Actor => {
  const actor = ctx.switchToHttp().getRequest<AuthedRequest>().actor;
  if (!actor) throw new AppError('UNAUTHENTICATED');
  return actor;
});

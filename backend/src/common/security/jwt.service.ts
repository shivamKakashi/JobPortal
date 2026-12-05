import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';
import { env } from '../../config/env';
import type { PlatformRole } from '../context/request-context';

export const ACCESS_TOKEN_TTL_SECONDS = 600;

export interface AccessClaims {
  sub: string;
  role: PlatformRole;
  sid: string;
}

/** Access tokens: HS256 JWT, 10 minutes, claims sub/role/sid/iss/aud/iat/exp/jti (PRD D18, §6.1). */
@Injectable()
export class JwtService {
  private readonly key = new TextEncoder().encode(env().JWT_SECRET);

  sign(claims: AccessClaims): Promise<string> {
    const cfg = env();
    return new SignJWT({ role: claims.role, sid: claims.sid })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(claims.sub)
      .setIssuer(cfg.JWT_ISSUER)
      .setAudience(cfg.JWT_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
      .setJti(randomUUID())
      .sign(this.key);
  }

  /** Returns null for any invalid, expired or malformed token. */
  async verify(token: string): Promise<AccessClaims | null> {
    const cfg = env();
    try {
      const { payload } = await jwtVerify(token, this.key, {
        algorithms: ['HS256'],
        issuer: cfg.JWT_ISSUER,
        audience: cfg.JWT_AUDIENCE,
        requiredClaims: ['sub', 'sid', 'role', 'exp', 'iat', 'jti'],
      });
      if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string' || typeof payload.role !== 'string') {
        return null;
      }
      return { sub: payload.sub, sid: payload.sid, role: payload.role as PlatformRole };
    } catch {
      return null;
    }
  }
}

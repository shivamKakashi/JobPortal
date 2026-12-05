import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { AppError } from '../errors/app-error';
import type { AuthedRequest } from '../security/decorators';

export interface RateLimitRule {
  /** Bucket name, e.g. 'login'. */
  name: string;
  limit: number;
  windowSeconds: number;
  /** What the bucket is keyed on. `email` reads `body.email` (lower-cased). */
  by: Array<'ip' | 'user' | 'email'>;
}

const RATE_LIMIT = 'http:rateLimit';

/** Route-specific limits (PRD §6.6). They replace the default signed-in / public limit. */
export const RateLimit = (...rules: RateLimitRule[]) => SetMetadata(RATE_LIMIT, rules);

export const LIMITS = {
  login: { name: 'login', limit: 10, windowSeconds: 900, by: ['ip', 'email'] },
  signupPerIp: { name: 'signup-ip', limit: 5, windowSeconds: 3600, by: ['ip'] },
  signupPerEmail: { name: 'signup-email', limit: 3, windowSeconds: 3600, by: ['email'] },
  fileUploadInit: { name: 'upload-init', limit: 30, windowSeconds: 3600, by: ['user'] },
  apply: { name: 'apply', limit: 30, windowSeconds: 86_400, by: ['user'] },
} satisfies Record<string, RateLimitRule>;

const DEFAULT_SIGNED_IN: RateLimitRule = { name: 'default-user', limit: 300, windowSeconds: 60, by: ['user'] };
const DEFAULT_PUBLIC: RateLimitRule = { name: 'default-ip', limit: 120, windowSeconds: 60, by: ['ip'] };

/** Fixed-window counters. In-memory: swap for Redis/Postgres before running more than one API instance. */
export interface RateLimitStore {
  hit(key: string, windowSeconds: number): { count: number; resetAt: number };
}

export class MemoryRateLimitStore implements RateLimitStore {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();
  private lastSweep = Date.now();

  hit(key: string, windowSeconds: number): { count: number; resetAt: number } {
    const now = Date.now();
    if (now - this.lastSweep > 60_000) this.sweep(now);
    const current = this.buckets.get(key);
    if (!current || current.resetAt <= now) {
      const fresh = { count: 1, resetAt: now + windowSeconds * 1000 };
      this.buckets.set(key, fresh);
      return fresh;
    }
    current.count += 1;
    return current;
  }

  private sweep(now: number): void {
    for (const [k, v] of this.buckets) if (v.resetAt <= now) this.buckets.delete(k);
    this.lastSweep = now;
  }
}

/** Runs after AuthGuard so signed-in requests are keyed per user. Sets RateLimit-* headers. */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly store: RateLimitStore = new MemoryRateLimitStore();

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const res = context.switchToHttp().getResponse<Response>();
    const custom = this.reflector.getAllAndOverride<RateLimitRule[] | undefined>(RATE_LIMIT, [
      context.getHandler(),
      context.getClass(),
    ]);
    const rules = custom?.length ? custom : [req.actor ? DEFAULT_SIGNED_IN : DEFAULT_PUBLIC];

    let tightest: { limit: number; remaining: number; resetAt: number } | undefined;
    for (const rule of rules) {
      const key = this.keyFor(rule, req);
      if (!key) continue;
      const { count, resetAt } = this.store.hit(key, rule.windowSeconds);
      const remaining = Math.max(0, rule.limit - count);
      if (!tightest || remaining < tightest.remaining) tightest = { limit: rule.limit, remaining, resetAt };
      if (count > rule.limit) {
        const retryAfter = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
        this.setHeaders(res, rule.limit, 0, resetAt);
        throw new AppError('RATE_LIMIT_EXCEEDED', `Too many requests; retry in ${retryAfter}s`, undefined, undefined, {
          'Retry-After': String(retryAfter),
        });
      }
    }
    if (tightest) this.setHeaders(res, tightest.limit, tightest.remaining, tightest.resetAt);
    return true;
  }

  private keyFor(rule: RateLimitRule, req: AuthedRequest): string | null {
    const parts: string[] = [rule.name];
    for (const dim of rule.by) {
      if (dim === 'ip') parts.push(`ip:${req.ip ?? 'unknown'}`);
      else if (dim === 'user') parts.push(`u:${req.actor?.userId ?? `ip:${req.ip}`}`);
      else {
        const email = (req.body as { email?: unknown } | undefined)?.email;
        if (typeof email !== 'string' || !email) return rule.by.length === 1 ? null : parts.join('|');
        parts.push(`e:${email.trim().toLowerCase()}`);
      }
    }
    return parts.join('|');
  }

  private setHeaders(res: Response, limit: number, remaining: number, resetAt: number): void {
    res.setHeader('RateLimit-Limit', String(limit));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(Math.max(0, Math.ceil((resetAt - Date.now()) / 1000))));
  }
}

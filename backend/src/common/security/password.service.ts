import { Injectable, Logger } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { createHash } from 'node:crypto';
import { env } from '../../config/env';
import { AppError } from '../errors/app-error';

// OWASP-recommended argon2id parameters (19 MiB, 2 iterations).
const ARGON_OPTS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

@Injectable()
export class PasswordService {
  private readonly logger = new Logger(PasswordService.name);
  private dummyHash?: Promise<string>;

  hash(password: string): Promise<string> {
    return hash(password, ARGON_OPTS);
  }

  async verify(passwordHash: string, password: string): Promise<boolean> {
    try {
      return await verify(passwordHash, password);
    } catch {
      return false;
    }
  }

  /** Burns the same time as a real verify so unknown emails are not detectable by timing. */
  async verifyDummy(password: string): Promise<void> {
    this.dummyHash ??= this.hash('dummy-password-for-timing');
    await this.verify(await this.dummyHash, password);
  }

  /**
   * PRD §6.1: 12–128 chars (checked by the schema) and not in a breached-password list.
   * Uses the HIBP k-anonymity range API: only the first 5 hex chars of the SHA-1 leave the server.
   * Fails open if the service is unreachable so sign-up never hard-depends on a third party.
   */
  async assertAcceptable(password: string, field = 'password'): Promise<void> {
    if (!env().BREACHED_PASSWORD_CHECK) return;
    const sha1 = createHash('sha1').update(password).digest('hex').toUpperCase();
    const prefix = sha1.slice(0, 5);
    const suffix = sha1.slice(5);
    try {
      const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
        headers: { 'Add-Padding': 'true' },
        signal: AbortSignal.timeout(2500),
      });
      if (!res.ok) return;
      const body = await res.text();
      const breached = body.split('\n').some((line) => {
        const [hashSuffix, count] = line.trim().split(':');
        return hashSuffix === suffix && Number(count) > 0;
      });
      if (breached) {
        throw AppError.validation([
          { field, code: 'PASSWORD_BREACHED', message: 'This password has appeared in a data breach; choose another' },
        ]);
      }
    } catch (err) {
      if (err instanceof AppError) throw err;
      this.logger.warn(`Breached-password check skipped: ${(err as Error).message}`);
    }
  }
}

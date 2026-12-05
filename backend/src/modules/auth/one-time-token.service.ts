import { Injectable } from '@nestjs/common';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { Queryable } from '../../db/db.service';
import { oneTimeTokens, oneTimeTokenPurpose } from '../../db/schema';
import { AppError } from '../../common/errors/app-error';
import { addMinutes, generateToken, sha256 } from '../../common/security/tokens';

type Purpose = (typeof oneTimeTokenPurpose.enumValues)[number];

/** Link lifetimes (PRD §6.1, §3.1). */
export const TOKEN_TTL_MINUTES: Record<Purpose, number> = {
  STUDENT_REGISTRATION: 24 * 60,
  EMAIL_VERIFICATION: 24 * 60,
  ACCOUNT_ACTIVATION: 24 * 60,
  PASSWORD_RESET: 15,
};

export type OneTimeToken = typeof oneTimeTokens.$inferSelect;

/** Single-use emailed links. Issuing a new link kills older unused links of the same purpose. */
@Injectable()
export class OneTimeTokenService {
  async issue(
    q: Queryable,
    input: { purpose: Purpose; email: string; userId?: string | null; payload?: Record<string, unknown> },
  ): Promise<{ token: string; expiresAt: Date }> {
    const now = new Date();
    await q
      .update(oneTimeTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(oneTimeTokens.email, input.email),
          eq(oneTimeTokens.purpose, input.purpose),
          isNull(oneTimeTokens.usedAt),
        ),
      );
    const token = generateToken();
    const expiresAt = addMinutes(now, TOKEN_TTL_MINUTES[input.purpose]);
    await q.insert(oneTimeTokens).values({
      purpose: input.purpose,
      tokenHash: sha256(token),
      email: input.email,
      userId: input.userId ?? null,
      payload: input.payload ?? {},
      expiresAt,
    });
    return { token, expiresAt };
  }

  /** Looks up a live token without using it. Expired, used or unknown → 410 LINK_EXPIRED. */
  async peek(q: Queryable, purpose: Purpose, token: string): Promise<OneTimeToken> {
    const [row] = await q
      .select()
      .from(oneTimeTokens)
      .where(
        and(
          eq(oneTimeTokens.tokenHash, sha256(token)),
          eq(oneTimeTokens.purpose, purpose),
          isNull(oneTimeTokens.usedAt),
          gt(oneTimeTokens.expiresAt, new Date()),
        ),
      )
      .limit(1);
    if (!row) throw new AppError('LINK_EXPIRED');
    return row;
  }

  /** Atomically marks the token used; a concurrent second use gets 410. Call inside a transaction. */
  async consume(q: Queryable, purpose: Purpose, token: string): Promise<OneTimeToken> {
    const [row] = await q
      .update(oneTimeTokens)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(oneTimeTokens.tokenHash, sha256(token)),
          eq(oneTimeTokens.purpose, purpose),
          isNull(oneTimeTokens.usedAt),
          gt(oneTimeTokens.expiresAt, new Date()),
        ),
      )
      .returning();
    if (!row) throw new AppError('LINK_EXPIRED');
    return row;
  }
}

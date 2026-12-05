import { Injectable } from '@nestjs/common';
import { and, count, desc, eq, gt, isNull } from 'drizzle-orm';
import type { Actor } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { API_TOKEN_PREFIX } from '../../common/security/decorators';
import { addDays, generateToken, sha256 } from '../../common/security/tokens';
import { DbService } from '../../db/db.service';
import { apiTokens } from '../../db/schema';
import { FeatureFlagsService } from '../settings/feature-flags.service';

const MAX_ACTIVE_TOKENS = 10;

/** Personal access tokens for AI tools (MCP). The raw token is returned once, on creation. */
@Injectable()
export class ApiTokenService {
  constructor(
    private readonly dbs: DbService,
    private readonly flags: FeatureFlagsService,
  ) {}

  private live(userId: string) {
    return and(eq(apiTokens.userId, userId), isNull(apiTokens.revokedAt), gt(apiTokens.expiresAt, new Date()));
  }

  async list(actor: Actor) {
    await this.flags.require('mcp_access');
    const rows = await this.dbs.read((db) => db.select().from(apiTokens).where(this.live(actor.userId)).orderBy(desc(apiTokens.createdAt)));
    return rows.map((r) => this.view(r));
  }

  async create(actor: Actor, input: { name: string; allowWrites: boolean; expiresInDays: number }) {
    await this.flags.require('mcp_access');
    const token = `${API_TOKEN_PREFIX}${generateToken()}`;
    const row = await this.dbs.tx(async (tx) => {
      const [{ n }] = await tx.select({ n: count() }).from(apiTokens).where(this.live(actor.userId));
      if (n >= MAX_ACTIVE_TOKENS) throw new AppError('CONFLICT', `You can have at most ${MAX_ACTIVE_TOKENS} active tokens; revoke one first`);
      const [created] = await tx
        .insert(apiTokens)
        .values({
          userId: actor.userId,
          name: input.name,
          tokenHash: sha256(token),
          tokenPrefix: token.slice(0, API_TOKEN_PREFIX.length + 6),
          allowWrites: input.allowWrites,
          expiresAt: addDays(new Date(), input.expiresInDays),
        })
        .returning();
      return created;
    });
    return { ...this.view(row), token };
  }

  async revoke(actor: Actor, tokenId: string): Promise<void> {
    const revoked = await this.dbs.tx((tx) =>
      tx
        .update(apiTokens)
        .set({ revokedAt: new Date() })
        .where(and(eq(apiTokens.id, tokenId), eq(apiTokens.userId, actor.userId), isNull(apiTokens.revokedAt)))
        .returning({ id: apiTokens.id }),
    );
    if (!revoked.length) throw new AppError('NOT_FOUND', 'Token not found');
  }

  private view(r: typeof apiTokens.$inferSelect) {
    return { tokenId: r.id, name: r.name, tokenPrefix: r.tokenPrefix, allowWrites: r.allowWrites, lastUsedAt: r.lastUsedAt, expiresAt: r.expiresAt, createdAt: r.createdAt };
  }
}

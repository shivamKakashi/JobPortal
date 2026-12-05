import { Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { DbService, Queryable } from '../../db/db.service';
import { platformSettings } from '../../db/schema';

export type PlatformSettings = typeof platformSettings.$inferSelect;

const CACHE_MS = 30_000;

/** Reads the single platform_settings row (PRD §10.1), cached briefly. */
@Injectable()
export class PlatformSettingsService {
  private cache?: { value: PlatformSettings; at: number };

  constructor(private readonly dbs: DbService) {}

  async get(q: Queryable = this.dbs.db): Promise<PlatformSettings> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache.value;
    const [row] = await q.select().from(platformSettings).where(eq(platformSettings.id, 1));
    if (!row) throw new Error('platform_settings row missing; run migrations');
    this.cache = { value: row, at: Date.now() };
    return row;
  }

  invalidate(): void {
    this.cache = undefined;
  }
}

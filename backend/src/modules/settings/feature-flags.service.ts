import { Injectable } from '@nestjs/common';
import { DbService } from '../../db/db.service';
import { featureFlags } from '../../db/schema';
import { AppError } from '../../common/errors/app-error';

const CACHE_MS = 15_000;

/** Reads feature_flags (PRD §7.10), cached briefly. Unknown flags are off. */
@Injectable()
export class FeatureFlagsService {
  private cache?: { value: Map<string, boolean>; at: number };

  constructor(private readonly dbs: DbService) {}

  async isEnabled(key: string): Promise<boolean> {
    if (!this.cache || Date.now() - this.cache.at > CACHE_MS) {
      const rows = await this.dbs.read((db) => db.select({ key: featureFlags.key, enabled: featureFlags.enabled }).from(featureFlags));
      this.cache = { value: new Map(rows.map((r) => [r.key, r.enabled])), at: Date.now() };
    }
    return this.cache.value.get(key) ?? false;
  }

  /** 404 for a switched-off feature, as if the endpoint did not exist yet. */
  async require(key: string): Promise<void> {
    if (!(await this.isEnabled(key))) throw new AppError('NOT_FOUND', `Feature ${key} is not enabled`);
  }

  invalidate(): void {
    this.cache = undefined;
  }
}

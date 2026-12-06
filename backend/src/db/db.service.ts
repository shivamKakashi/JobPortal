import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { drizzle, PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { requestContext } from '../common/context/request-context';
import { env } from '../config/env';
import { translateDbError } from './db-errors';
import * as schema from './schema';

export type Database = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];
/** Anything that can run queries: the root client or an open transaction. */
export type Queryable = Database | Tx;

export interface TxOptions {
  /** Lets audited HiLabs Admin overrides bypass state-machine triggers (PRD §5.1). */
  override?: boolean;
}

@Injectable()
export class DbService implements OnModuleDestroy {
  private readonly logger = new Logger(DbService.name);
  private readonly client: postgres.Sql;
  readonly db: Database;

  constructor() {
    const cfg = env();
    this.client = postgres(cfg.DATABASE_URL, {
      max: cfg.DATABASE_POOL_MAX,
      // Supabase's transaction pooler (port 6543) does not support prepared statements.
      prepare: false,
      idle_timeout: 30,
      connect_timeout: 10,
      onnotice: () => undefined,
    });
    this.db = drizzle(this.client, { schema, casing: 'snake_case' });
  }

  /**
   * Runs `fn` in a transaction with app.user_id / app.role / app.request_id set
   * (transaction-local, safe under the transaction pooler) so triggers can enforce
   * role rules and write audit rows (PRD §6.7). DB errors are translated to AppErrors.
   */
  async tx<T>(fn: (tx: Tx) => Promise<T>, opts: TxOptions = {}): Promise<T> {
    const ctx = requestContext.get();
    try {
      return await this.db.transaction(async (tx) => {
        await tx.execute(sql`
          select
            set_config('app.user_id', ${ctx?.actor?.userId ?? ''}, true),
            set_config('app.role', ${ctx?.actor?.role ?? 'SYSTEM'}, true),
            set_config('app.request_id', ${ctx?.requestId ?? ''}, true),
            set_config('app.ip', ${ctx?.ip ?? ''}, true),
            set_config('app.override', ${opts.override ? 'on' : 'off'}, true)
        `);
        return fn(tx);
      });
    } catch (err) {
      throw translateDbError(err);
    }
  }

  /** Plain read outside a transaction, with the same error translation. */
  async read<T>(fn: (db: Database) => Promise<T>): Promise<T> {
    try {
      return await fn(this.db);
    } catch (err) {
      throw translateDbError(err);
    }
  }

  async ping(): Promise<boolean> {
    try {
      await this.db.execute(sql`select 1`);
      return true;
    } catch (err) {
      this.logger.warn(`DB ping failed: ${(err as Error).message}`);
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.end({ timeout: 5 });
  }
}

// just checking
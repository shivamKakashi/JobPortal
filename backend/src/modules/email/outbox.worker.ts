import { Inject, Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { env } from '../../config/env';
import { DbService } from '../../db/db.service';
import { EMAIL_PROVIDER, EmailProvider } from './email.provider';
import { renderEmail } from './templates';

const POLL_MS = 5_000;
const BATCH = 20;
const MAX_ATTEMPTS = 8;
/** Daily headroom kept for security mail; notifications wait for the next UTC day below it. */
const SECURITY_RESERVE_FRACTION = 0.15;

interface OutboxRow {
  id: string;
  to_email: string;
  category: 'SECURITY' | 'NOTIFICATION';
  template: string;
  payload: Record<string, unknown>;
  attempts: number;
}

/**
 * Delivers email_outbox rows (PRD §5.4). Safe to run on several instances
 * (FOR UPDATE SKIP LOCKED). Counts sends per UTC day against EMAIL_DAILY_CAP.
 */
@Injectable()
export class OutboxWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(OutboxWorker.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly dbs: DbService,
    @Inject(EMAIL_PROVIDER) private readonly provider: EmailProvider,
  ) {}

  onApplicationBootstrap(): void {
    if (process.env.WORKERS === 'off' || env().NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), POLL_MS);
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.recoverStuck();
      const rows = await this.claimBatch();
      for (const row of rows) await this.deliver(row);
    } catch (err) {
      this.logger.error(`Outbox tick failed: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  private async recoverStuck(): Promise<void> {
    await this.dbs.db.execute(sql`
      update email_outbox set status = 'PENDING'
      where status = 'SENDING' and next_attempt_at < now() - interval '5 minutes'`);
  }

  private async claimBatch(): Promise<OutboxRow[]> {
    const cap = env().EMAIL_DAILY_CAP;
    const reserve = Math.max(5, Math.floor(cap * SECURITY_RESERVE_FRACTION));
    const [{ sent }] = (await this.dbs.db.execute(sql`
      select count(*)::int as sent from email_outbox
      where sent_on = (now() at time zone 'utc')::date`)) as unknown as Array<{ sent: number }>;
    const remaining = cap - sent;
    const allowNotifications = remaining > reserve;
    // Security mail is always attempted, even past the cap; the provider is the final judge.
    const limit = Math.max(1, Math.min(BATCH, remaining > 0 ? remaining : BATCH));

    return (await this.dbs.db.execute(sql`
      update email_outbox set status = 'SENDING', attempts = attempts + 1, next_attempt_at = now()
      where id in (
        select id from email_outbox
        where status = 'PENDING' and next_attempt_at <= now()
          and (category = 'SECURITY' or ${allowNotifications})
        order by (category = 'SECURITY') desc, created_at
        limit ${limit}
        for update skip locked
      )
      returning id, to_email, category, template, payload, attempts`)) as unknown as OutboxRow[];
  }

  private async deliver(row: OutboxRow): Promise<void> {
    try {
      const rendered = renderEmail(row.template, row.payload);
      const { messageId } = await this.provider.send({ to: row.to_email, ...rendered, idempotencyKey: row.id });
      await this.dbs.db.execute(sql`
        update email_outbox
        set status = 'SENT', sent_at = now(), sent_on = (now() at time zone 'utc')::date,
            provider_message_id = ${messageId}, last_error = null
        where id = ${row.id}`);
    } catch (err) {
      const message = (err as Error).message.slice(0, 1000);
      const failed = row.attempts >= MAX_ATTEMPTS;
      const backoffMinutes = Math.min(60, 2 ** row.attempts);
      this.logger.warn(`Email ${row.id} attempt ${row.attempts} failed: ${message}`);
      await this.dbs.db.execute(sql`
        update email_outbox
        set status = ${failed ? 'FAILED' : 'PENDING'}::outbox_status, last_error = ${message},
            next_attempt_at = now() + make_interval(mins => ${backoffMinutes})
        where id = ${row.id}`);
    }
  }
}

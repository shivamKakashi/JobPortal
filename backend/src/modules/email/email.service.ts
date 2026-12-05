import { Injectable } from '@nestjs/common';
import type { Queryable } from '../../db/db.service';
import { emailOutbox } from '../../db/schema';
import type { EmailTemplate } from './templates';

export interface EnqueueEmail {
  to: string;
  userId?: string | null;
  /** SECURITY mail (verification, activation, reset, security alerts) is sent first and never held. */
  category: 'SECURITY' | 'NOTIFICATION';
  template: EmailTemplate;
  payload?: Record<string, unknown>;
}

/**
 * Writes to the outbox inside the caller's transaction, so an email is sent only if
 * the business change commits. The OutboxWorker delivers it.
 */
@Injectable()
export class EmailService {
  async enqueue(q: Queryable, email: EnqueueEmail): Promise<void> {
    await q.insert(emailOutbox).values({
      toEmail: email.to,
      userId: email.userId ?? null,
      category: email.category,
      template: email.template,
      payload: email.payload ?? {},
    });
  }
}

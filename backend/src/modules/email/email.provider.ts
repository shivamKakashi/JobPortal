import { Logger } from '@nestjs/common';
import { Resend } from 'resend';

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Lets the provider de-duplicate retries of the same outbox row. */
  idempotencyKey: string;
}

/** PRD D25: Resend behind an interface so switching (e.g. to SES) is a config change. */
export interface EmailProvider {
  send(email: OutgoingEmail): Promise<{ messageId: string }>;
}

export const EMAIL_PROVIDER = Symbol('EMAIL_PROVIDER');

export class ResendEmailProvider implements EmailProvider {
  private readonly client: Resend;

  constructor(
    apiKey: string,
    private readonly from: string,
  ) {
    this.client = new Resend(apiKey);
  }

  async send(email: OutgoingEmail): Promise<{ messageId: string }> {
    const { data, error } = await this.client.emails.send(
      { from: this.from, to: email.to, subject: email.subject, html: email.html, text: email.text },
      { idempotencyKey: email.idempotencyKey },
    );
    if (error || !data) throw new Error(`Resend: ${error?.name ?? 'unknown'}: ${error?.message ?? 'no data'}`);
    return { messageId: data.id };
  }
}

/** Local development: prints the email (including links) to the server log. */
export class ConsoleEmailProvider implements EmailProvider {
  private readonly logger = new Logger('Email');

  async send(email: OutgoingEmail): Promise<{ messageId: string }> {
    this.logger.log(`\n──── to: ${email.to}\n──── subject: ${email.subject}\n${email.text}\n────`);
    return { messageId: `console-${email.idempotencyKey}` };
  }
}

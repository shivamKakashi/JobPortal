import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { AppError } from '../../common/errors/app-error';
import { ApiZodQuery } from '../../common/http/openapi';
import { Public } from '../../common/security/decorators';
import { ZodPipe } from '../../common/validation/zod.pipe';
import { DbService } from '../../db/db.service';
import { emailOutbox } from '../../db/schema';

/** Reserved TLD (RFC 2606): never deliverable, so real users' tokens can never be read here. */
export const TEST_EMAIL_DOMAIN = 'hilabs-careers.test';

/** user@hilabs-careers.test or user@<anything>.hilabs-careers.test (per-run company domains). */
export function isTestEmail(email: string): boolean {
  const domain = email.split('@')[1] ?? '';
  return domain === TEST_EMAIL_DOMAIN || domain.endsWith(`.${TEST_EMAIL_DOMAIN}`);
}

const MailboxQuery = z.object({
  to: z.string().trim().toLowerCase().max(254),
  template: z.string().trim().max(60).optional(),
});

/**
 * Testing aid for the Postman end-to-end sequence: the newest email queued for a test address,
 * with its one-time token. Only mounted when DEV_MAILBOX=true outside production (see DevModule).
 */
@ApiTags('Dev (testing only)')
@Public()
@Controller('dev')
export class DevMailboxController {
  constructor(private readonly dbs: DbService) {}

  @ApiOperation({ summary: 'Latest email to a test address', description: `Only for addresses at ${TEST_EMAIL_DOMAIN} or its subdomains.` })
  @ApiZodQuery(MailboxQuery)
  @Get('mailbox')
  async mailbox(@Query(new ZodPipe(MailboxQuery)) q: z.output<typeof MailboxQuery>) {
    if (!isTestEmail(q.to)) {
      throw new AppError('FORBIDDEN', `The dev mailbox only serves ${TEST_EMAIL_DOMAIN} addresses`);
    }
    const [row] = await this.dbs.read((db) =>
      db
        .select()
        .from(emailOutbox)
        .where(and(eq(emailOutbox.toEmail, q.to), q.template ? eq(emailOutbox.template, q.template) : undefined))
        .orderBy(desc(emailOutbox.createdAt))
        .limit(1),
    );
    if (!row) throw new AppError('NOT_FOUND', 'No email for this address yet');
    const token = typeof row.payload.token === 'string' ? row.payload.token : null;
    return { to: row.toEmail, template: row.template, token, payload: row.payload, createdAt: row.createdAt };
  }
}

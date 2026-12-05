/**
 * Creates the first HiLabs Admin (MASTER_ADMIN) and prints a one-time activation link.
 * Every other account is created through the API from here on.
 *
 *   SEED_MASTER_ADMIN_EMAIL=you@hilabs.in SEED_MASTER_ADMIN_NAME="Your Name" npm run seed:admin
 */
import 'reflect-metadata';
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { eq } from 'drizzle-orm';
import { AppModule } from '../src/app.module';
import { DbService } from '../src/db/db.service';
import { users } from '../src/db/schema';
import { OneTimeTokenService } from '../src/modules/auth/one-time-token.service';
import { EmailService } from '../src/modules/email/email.service';
import { FRONTEND_PATHS, frontendLink } from '../src/modules/email/templates';

async function main(): Promise<void> {
  process.env.WORKERS = 'off';
  const email = process.env.SEED_MASTER_ADMIN_EMAIL?.trim().toLowerCase();
  const name = process.env.SEED_MASTER_ADMIN_NAME?.trim();
  if (!email || !name) throw new Error('Set SEED_MASTER_ADMIN_EMAIL and SEED_MASTER_ADMIN_NAME');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const dbs = app.get(DbService);
    const tokens = app.get(OneTimeTokenService);
    const mail = app.get(EmailService);

    const token = await dbs.tx(async (tx) => {
      const [existing] = await tx.select().from(users).where(eq(users.email, email)).limit(1);
      if (existing && existing.status !== 'PENDING_ACTIVATION') {
        throw new Error(`${email} already exists with status ${existing.status}`);
      }
      const user =
        existing ??
        (await tx.insert(users).values({ email, name, role: 'MASTER_ADMIN', status: 'PENDING_ACTIVATION' }).returning())[0];
      const issued = await tokens.issue(tx, { purpose: 'ACCOUNT_ACTIVATION', email, userId: user.id });
      await mail.enqueue(tx, {
        to: email,
        userId: user.id,
        category: 'SECURITY',
        template: 'account_activation',
        payload: { token: issued.token, name },
      });
      return issued.token;
    });

    console.log(`\nHiLabs Admin ${email} is ready to activate (link valid 24 h):`);
    console.log(`  ${frontendLink(FRONTEND_PATHS.accountActivation, token)}`);
    console.log(`  or: POST /api/v1/account-activations/${token}  { "password": "..." }\n`);
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

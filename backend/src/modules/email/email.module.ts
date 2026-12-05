import { Global, Module } from '@nestjs/common';
import { env } from '../../config/env';
import { ConsoleEmailProvider, EMAIL_PROVIDER, ResendEmailProvider } from './email.provider';
import { EmailService } from './email.service';
import { OutboxWorker } from './outbox.worker';

@Global()
@Module({
  providers: [
    {
      provide: EMAIL_PROVIDER,
      useFactory: () => {
        const cfg = env();
        return cfg.EMAIL_PROVIDER === 'resend'
          ? new ResendEmailProvider(cfg.RESEND_API_KEY!, cfg.EMAIL_FROM)
          : new ConsoleEmailProvider();
      },
    },
    EmailService,
    OutboxWorker,
  ],
  exports: [EmailService],
})
export class EmailModule {}

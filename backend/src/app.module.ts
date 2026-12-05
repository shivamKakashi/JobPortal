import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { CommonModule } from './common/common.module';
import { ProblemDetailsFilter } from './common/errors/problem-details.filter';
import { EnvelopeInterceptor } from './common/http/envelope.interceptor';
import { RateLimitGuard } from './common/http/rate-limit';
import { AuthGuard } from './common/security/auth.guard';
import { DbModule } from './db/db.module';
import { AdminModule } from './modules/admin/admin.module';
import { AllowlistModule } from './modules/allowlist/allowlist.module';
import { ApplicationsModule } from './modules/applications/applications.module';
import { AuthModule } from './modules/auth/auth.module';
import { DevModule } from './modules/dev/dev.module';
import { CompaniesModule } from './modules/companies/companies.module';
import { EmailModule } from './modules/email/email.module';
import { FilesModule } from './modules/files/files.module';
import { HealthController } from './modules/health/health.controller';
import { JobsModule } from './modules/jobs/jobs.module';
import { McpModule } from './modules/mcp/mcp.module';
import { OAuthModule } from './modules/oauth/oauth.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { StudentsModule } from './modules/students/students.module';

@Module({
  imports: [DbModule, CommonModule, EmailModule, NotificationsModule, AuthModule, FilesModule, AllowlistModule, CompaniesModule, StudentsModule, JobsModule, ApplicationsModule, AdminModule, McpModule, OAuthModule, DevModule.register()],
  controllers: [HealthController],
  providers: [
    // Order matters: authenticate first so rate limits can key on the user.
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_INTERCEPTOR, useClass: EnvelopeInterceptor },
    { provide: APP_FILTER, useClass: ProblemDetailsFilter },
  ],
})
export class AppModule {}

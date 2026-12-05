import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { ApplicationsModule } from '../applications/applications.module';
import { CompaniesModule } from '../companies/companies.module';
import { JobsModule } from '../jobs/jobs.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { StudentsModule } from '../students/students.module';
import { ApiTokenService } from './api-token.service';
import { ApiTokensController } from './api-tokens.controller';
import { McpController } from './mcp.controller';

@Module({
  imports: [JobsModule, ApplicationsModule, StudentsModule, NotificationsModule, CompaniesModule, AdminModule],
  controllers: [McpController, ApiTokensController],
  providers: [ApiTokenService],
})
export class McpModule {}

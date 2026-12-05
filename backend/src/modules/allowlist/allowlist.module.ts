import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminAllowlistController, ProgramsController, RegistrationController } from './allowlist.controller';
import { AllowlistService } from './allowlist.service';
import { ImportWorker } from './import.worker';

@Module({
  imports: [AuthModule],
  controllers: [RegistrationController, ProgramsController, AdminAllowlistController],
  providers: [AllowlistService, ImportWorker],
  exports: [AllowlistService],
})
export class AllowlistModule {}

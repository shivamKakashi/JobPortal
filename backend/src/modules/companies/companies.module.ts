import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import {
  AdminCompaniesController,
  CompanyRegistrationController,
  CompanyTeamController,
  HrInvitationPublicController,
} from './companies.controller';
import { CompanyOnboardingService } from './company-onboarding.service';
import { CompanyTeamService } from './company-team.service';

@Module({
  imports: [AuthModule],
  controllers: [AdminCompaniesController, CompanyRegistrationController, CompanyTeamController, HrInvitationPublicController],
  providers: [CompanyOnboardingService, CompanyTeamService],
  exports: [CompanyOnboardingService],
})
export class CompaniesModule {}

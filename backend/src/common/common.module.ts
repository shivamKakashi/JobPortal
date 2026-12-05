import { Global, Module } from '@nestjs/common';
import { FeatureFlagsService } from '../modules/settings/feature-flags.service';
import { PlatformSettingsService } from '../modules/settings/platform-settings.service';
import { IdempotencyInterceptor } from './http/idempotency.interceptor';
import { JwtService } from './security/jwt.service';
import { CompanyAccessService } from './security/company-access.service';
import { PasswordService } from './security/password.service';

@Global()
@Module({
  providers: [JwtService, PasswordService, PlatformSettingsService, IdempotencyInterceptor, CompanyAccessService, FeatureFlagsService],
  exports: [JwtService, PasswordService, PlatformSettingsService, IdempotencyInterceptor, CompanyAccessService, FeatureFlagsService],
})
export class CommonModule {}

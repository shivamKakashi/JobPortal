import { Module } from '@nestjs/common';
import { ConnectedAppsController, OAuthController, OAuthDiscoveryController } from './oauth.controller';
import { OAuthService } from './oauth.service';

@Module({
  controllers: [OAuthDiscoveryController, OAuthController, ConnectedAppsController],
  providers: [OAuthService],
})
export class OAuthModule {}

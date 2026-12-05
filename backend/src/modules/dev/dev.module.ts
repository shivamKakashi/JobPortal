import { DynamicModule, Module } from '@nestjs/common';
import { env } from '../../config/env';
import { DevMailboxController } from './dev-mailbox.controller';

/** Mounted only when DEV_MAILBOX=true (startup refuses that combination in production). */
@Module({})
export class DevModule {
  static register(): DynamicModule {
    const on = env().DEV_MAILBOX && env().NODE_ENV !== 'production';
    return { module: DevModule, controllers: on ? [DevMailboxController] : [] };
  }
}

import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import type { Actor } from '../../common/context/request-context';
import { zPageQuery } from '../../common/http/cursor';
import { ApiZodBody, ApiZodQuery } from '../../common/http/openapi';
import { CurrentActor } from '../../common/security/decorators';
import { UuidPipe, ZodPipe } from '../../common/validation/zod.pipe';
import { NotificationsService } from './notifications.service';

const ListQuery = z.object({ ...zPageQuery, unreadOnly: z.enum(['true', 'false']).transform((v) => v === 'true').optional() });
const PreferencesBody = z.strictObject({
  preferences: z.array(z.strictObject({ type: z.string().min(1).max(60), emailEnabled: z.boolean() })).min(1).max(50),
});

/** PRD §7.9. */
@ApiTags('Notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @ApiOperation({ summary: 'My notifications', description: 'Newest first.' })
  @ApiZodQuery(ListQuery)
  @Get()
  list(@CurrentActor() actor: Actor, @Query(new ZodPipe(ListQuery)) q: z.output<typeof ListQuery>) {
    return this.notifications.list(actor, q);
  }

  @ApiOperation({ summary: 'Unread count' })
  @Get('unread-count')
  unread(@CurrentActor() actor: Actor) {
    return this.notifications.unreadCount(actor);
  }

  @ApiOperation({ summary: 'Email preferences per event', description: 'In-app is always on; security email cannot be turned off.' })
  @Get('preferences')
  preferences(@CurrentActor() actor: Actor) {
    return this.notifications.getPreferences(actor);
  }

  @ApiOperation({ summary: 'Change email preferences' })
  @ApiZodBody(PreferencesBody)
  @Put('preferences')
  putPreferences(@CurrentActor() actor: Actor, @Body(new ZodPipe(PreferencesBody)) body: z.output<typeof PreferencesBody>) {
    return this.notifications.putPreferences(actor, body.preferences);
  }

  @ApiOperation({ summary: 'Mark all read' })
  @Post('read-all')
  @HttpCode(200)
  readAll(@CurrentActor() actor: Actor) {
    return this.notifications.markAllRead(actor);
  }

  @ApiOperation({ summary: 'Mark one read' })
  @Post(':notificationId/read')
  @HttpCode(200)
  read(@CurrentActor() actor: Actor, @Param('notificationId', UuidPipe) id: string) {
    return this.notifications.markRead(actor, id);
  }
}

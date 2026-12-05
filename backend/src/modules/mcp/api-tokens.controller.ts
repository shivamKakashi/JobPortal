import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import type { Actor } from '../../common/context/request-context';
import { ApiZodBody } from '../../common/http/openapi';
import { CurrentActor } from '../../common/security/decorators';
import { UuidPipe, ZodPipe } from '../../common/validation/zod.pipe';
import { ApiTokenService } from './api-token.service';

const CreateBody = z.strictObject({
  name: z.string().trim().min(1).max(60),
  allowWrites: z.boolean().default(false),
  expiresInDays: z.number().int().min(1).max(365).default(90),
});

/** Personal access tokens for AI tools. Managed from a website session only, never with a token. */
@ApiTags('API tokens')
@Controller('auth/api-tokens')
export class ApiTokensController {
  constructor(private readonly tokens: ApiTokenService) {}

  @ApiOperation({ summary: 'My API tokens', description: 'Active tokens only. Needs the mcp_access flag.' })
  @Get()
  list(@CurrentActor() actor: Actor) {
    return this.tokens.list(actor);
  }

  @ApiOperation({ summary: 'Create an API token', description: 'The raw `token` is returned once and cannot be read again. 409 CONFLICT at 10 active tokens.' })
  @ApiZodBody(CreateBody)
  @Post()
  create(@CurrentActor() actor: Actor, @Body(new ZodPipe(CreateBody)) body: z.output<typeof CreateBody>) {
    return this.tokens.create(actor, body);
  }

  @ApiOperation({ summary: 'Revoke an API token' })
  @Delete(':tokenId')
  @HttpCode(204)
  async revoke(@CurrentActor() actor: Actor, @Param('tokenId', UuidPipe) tokenId: string): Promise<void> {
    await this.tokens.revoke(actor, tokenId);
  }
}

import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { z } from 'zod';
import type { Actor } from '../../common/context/request-context';
import { ApiZodBody } from '../../common/http/openapi';
import { RateLimit } from '../../common/http/rate-limit';
import { CurrentActor, Public } from '../../common/security/decorators';
import { UuidPipe, ZodPipe } from '../../common/validation/zod.pipe';
import { OAuthError, OAuthService } from './oauth.service';

const DecisionBody = z.strictObject({ approve: z.boolean(), allowWrites: z.boolean().default(false) });

function sendOAuthError(res: Response, err: unknown): void {
  if (!(err instanceof OAuthError)) throw err;
  res.status(err.status).set('Cache-Control', 'no-store').json({ error: err.error, error_description: err.description });
}

/** Discovery documents, served at the origin root (outside /api/v1) where AI apps look for them. */
@Public()
@Controller('.well-known')
export class OAuthDiscoveryController {
  constructor(private readonly oauth: OAuthService) {}

  private async send(res: Response, doc: () => object) {
    if (!(await this.oauth.enabled())) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    res.set('Cache-Control', 'public, max-age=300').json(doc());
  }

  @ApiExcludeEndpoint()
  @Get('oauth-protected-resource')
  resourceRoot(@Res() res: Response) {
    return this.send(res, () => this.oauth.protectedResourceMetadata());
  }

  @ApiExcludeEndpoint()
  @Get('oauth-protected-resource/api/v1/mcp')
  resourceForMcp(@Res() res: Response) {
    return this.send(res, () => this.oauth.protectedResourceMetadata());
  }

  @ApiExcludeEndpoint()
  @Get('oauth-authorization-server')
  authorizationServer(@Res() res: Response) {
    return this.send(res, () => this.oauth.authorizationServerMetadata());
  }
}

/**
 * OAuth 2.1 authorization server for MCP connectors (Claude, ChatGPT and other AI apps). The
 * protocol endpoints answer in OAuth's own format, not the API envelope.
 */
@ApiTags('OAuth for AI apps')
@Controller('oauth')
export class OAuthController {
  constructor(private readonly oauth: OAuthService) {}

  @ApiOperation({ summary: 'Authorization endpoint', description: 'Browser redirect. Sends the user to the consent page, or back to the app with an error.' })
  @Public()
  @Get('authorize')
  async authorize(@Query() query: Record<string, string>, @Res() res: Response) {
    const flat = Object.fromEntries(Object.entries(query).map(([k, v]) => [k, Array.isArray(v) ? undefined : v]));
    res.set('Cache-Control', 'no-store').redirect(302, await this.oauth.authorize(flat));
  }

  @ApiOperation({ summary: 'Token endpoint', description: 'authorization_code (PKCE S256) and refresh_token grants. Form-encoded or JSON.' })
  @Public()
  @RateLimit({ name: 'oauth-token', limit: 60, windowSeconds: 60, by: ['ip'] })
  @HttpCode(200)
  @Post('token')
  async token(@Req() req: Request, @Res() res: Response) {
    try {
      const tokens = await this.oauth.token((req.body ?? {}) as Record<string, unknown>);
      res.set({ 'Cache-Control': 'no-store', Pragma: 'no-cache' }).json(tokens);
    } catch (err) {
      sendOAuthError(res, err);
    }
  }

  @ApiOperation({ summary: 'Dynamic client registration (RFC 7591)' })
  @Public()
  @RateLimit({ name: 'oauth-register', limit: 20, windowSeconds: 3600, by: ['ip'] })
  @Post('register')
  async register(@Req() req: Request, @Res() res: Response) {
    try {
      if (!(await this.oauth.enabled())) throw new OAuthError('temporarily_unavailable', 'Connecting AI apps is switched off', 503);
      res.status(201).set('Cache-Control', 'no-store').json(await this.oauth.register(req.body));
    } catch (err) {
      sendOAuthError(res, err);
    }
  }

  @ApiOperation({ summary: 'Connection request shown on the consent page' })
  @Get('requests/:requestId')
  describe(@Param('requestId', UuidPipe) id: string) {
    return this.oauth.describeRequest(id);
  }

  @ApiOperation({ summary: 'Approve or deny a connection request', description: 'Returns the URL to send the browser to. 410 LINK_EXPIRED once expired or answered.' })
  @ApiZodBody(DecisionBody)
  @Post('requests/:requestId/decision')
  @HttpCode(200)
  decide(@CurrentActor() actor: Actor, @Param('requestId', UuidPipe) id: string, @Body(new ZodPipe(DecisionBody)) body: z.output<typeof DecisionBody>) {
    return this.oauth.decide(actor, id, body);
  }
}

/** AI apps the user has connected with OAuth. Managed from a website session only. */
@ApiTags('OAuth for AI apps')
@Controller('auth/connected-apps')
export class ConnectedAppsController {
  constructor(private readonly oauth: OAuthService) {}

  @ApiOperation({ summary: 'My connected AI apps' })
  @Get()
  list(@CurrentActor() actor: Actor) {
    return this.oauth.listGrants(actor);
  }

  @ApiOperation({ summary: 'Disconnect an AI app', description: 'Ends every token the app holds.' })
  @Delete(':grantId')
  @HttpCode(204)
  async disconnect(@CurrentActor() actor: Actor, @Param('grantId', UuidPipe) grantId: string): Promise<void> {
    await this.oauth.disconnect(actor, grantId);
  }
}

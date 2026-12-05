import { All, Controller, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Request, Response } from 'express';
import type { Actor } from '../../common/context/request-context';
import { AllowApiToken, CurrentActor } from '../../common/security/decorators';
import { DbService } from '../../db/db.service';
import { AdminService } from '../admin/admin.service';
import { ApplicationsService } from '../applications/applications.service';
import { CompanyOnboardingService } from '../companies/company-onboarding.service';
import { JobsService } from '../jobs/jobs.service';
import { NotificationsService } from '../notifications/notifications.service';
import { FeatureFlagsService } from '../settings/feature-flags.service';
import { StudentProfileService } from '../students/student-profile.service';
import { MCP_INSTRUCTIONS, McpServices, registerTools } from './mcp-tools';

/**
 * Model Context Protocol endpoint (Streamable HTTP) for AI tools such as Claude, Codex and
 * Antigravity. Stateless: each POST builds a server holding only the caller's tools, so one API
 * instance needs no session store and a restart loses nothing.
 */
@ApiExcludeController()
@Controller('mcp')
export class McpController {
  private readonly services: McpServices;

  constructor(
    private readonly flags: FeatureFlagsService,
    dbs: DbService,
    jobs: JobsService,
    applications: ApplicationsService,
    profiles: StudentProfileService,
    notifications: NotificationsService,
    onboarding: CompanyOnboardingService,
    admin: AdminService,
  ) {
    this.services = { dbs, jobs, applications, profiles, notifications, onboarding, admin };
  }

  @AllowApiToken()
  @All()
  async handle(@CurrentActor() actor: Actor, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.flags.require('mcp_access');

    // Stateless mode has no server-initiated stream (GET) and no session to end (DELETE).
    if (req.method !== 'POST') {
      res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null });
      return;
    }

    const server = new McpServer({ name: 'hilabs-careers', version: '1.0.0' }, { instructions: MCP_INSTRUCTIONS });
    // A website session may change data; an API token only when it was created with that permission.
    registerTools(server, actor, this.services, actor.apiToken ? actor.apiToken.allowWrites : true);

    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  }
}

import 'reflect-metadata';
import 'dotenv/config';
import { Logger, RequestMethod } from '@nestjs/common';
import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { registerBodyParser } from './common/http/body-parser';
import { DOCS_PATH, setupSwagger } from './common/http/openapi';
import { requestContextMiddleware } from './common/http/request-context.middleware';
import { env } from './config/env';

async function bootstrap(): Promise<void> {
  const cfg = env();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });

  // Behind one proxy hop (Render/Fly/Cloudflare) so req.ip is the client, not the proxy.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(requestContextMiddleware);
  const swagger = cfg.SWAGGER_ENABLED ?? cfg.NODE_ENV !== 'production';
  const strictHelmet = helmet();
  app.use((req: Request, res: Response, next: NextFunction) =>
    swagger && req.path.startsWith(`/${DOCS_PATH}`) ? next() : strictHelmet(req, res, next),
  );
  app.use(cookieParser());
  registerBodyParser(app.getHttpAdapter().getInstance());

  // PRD §6.1: only the frontend origin, with credentials (refresh cookie).
  const siteCors: CorsOptions = {
    origin: [cfg.FRONTEND_ORIGIN],
    credentials: true,
    allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key', 'If-Match', 'X-Request-Id'],
    exposedHeaders: [
      'ETag',
      'Idempotent-Replayed',
      'Retry-After',
      'RateLimit-Limit',
      'RateLimit-Remaining',
      'RateLimit-Reset',
      'X-Request-Id',
    ],
    maxAge: 600,
  };
  // MCP and its OAuth endpoints take bearer tokens, never cookies, so browser-based AI clients
  // on any origin may call them.
  const mcpCors: CorsOptions = {
    origin: '*',
    credentials: false,
    allowedHeaders: ['Authorization', 'Content-Type', 'Mcp-Protocol-Version', 'Mcp-Session-Id', 'Last-Event-ID'],
    exposedHeaders: ['WWW-Authenticate', 'Mcp-Session-Id'],
    maxAge: 600,
  };
  const openPaths = ['/.well-known/', '/api/v1/mcp', '/api/v1/oauth/token', '/api/v1/oauth/register'];
  app.enableCors((req: Request, callback: (err: Error | null, options: CorsOptions) => void) =>
    callback(null, openPaths.some((p) => req.path.startsWith(p)) ? mcpCors : siteCors),
  );

  // OAuth discovery documents live at the origin root, where AI apps look for them.
  app.setGlobalPrefix('api/v1', {
    exclude: [
      { path: '.well-known/oauth-protected-resource', method: RequestMethod.GET },
      { path: '.well-known/oauth-protected-resource/api/v1/mcp', method: RequestMethod.GET },
      { path: '.well-known/oauth-authorization-server', method: RequestMethod.GET },
    ],
  });
  app.enableShutdownHooks();
  if (swagger) setupSwagger(app);

  await app.listen(cfg.PORT);
  Logger.log(`HiLabs Careers API listening on :${cfg.PORT}/api/v1`, 'Bootstrap');
  if (swagger) Logger.log(`Swagger UI on http://localhost:${cfg.PORT}/${DOCS_PATH}`, 'Bootstrap');
}

void bootstrap();

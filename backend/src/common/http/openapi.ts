import { INestApplication } from '@nestjs/common';
import { ApiBody, ApiHeader, ApiQuery, DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { z, ZodType } from 'zod';

export const DOCS_PATH = 'api/docs';

/** Marks an operation as needing no access token (set by `@Public()`). */
export const PUBLIC_EXTENSION = 'x-public';

/** Request body schema generated from the same Zod schema the ZodPipe validates with. */
export function ApiZodBody(schema: ZodType, description?: string) {
  const { $schema: _, ...jsonSchema } = z.toJSONSchema(schema, {
    io: 'input',
    target: 'openapi-3.0',
    unrepresentable: 'any',
  }) as Record<string, unknown>;
  return ApiBody({ schema: jsonSchema, description });
}

/** Versioned write: send back the ETag from the last read (PRD §6.5). */
export const ApiIfMatch = () =>
  ApiHeader({ name: 'If-Match', required: true, description: 'ETag from the last GET of this resource' });

/** Documents each key of a Zod query schema as a query parameter. */
export function ApiZodQuery(schema: ZodType) {
  const json = z.toJSONSchema(schema, { io: 'input', target: 'openapi-3.0', unrepresentable: 'any' }) as {
    properties?: Record<string, Record<string, unknown>>;
    required?: string[];
  };
  const decorators = Object.entries(json.properties ?? {}).map(([name, prop]) =>
    ApiQuery({ name, required: json.required?.includes(name) ?? false, schema: prop as never }),
  );
  return (target: object, key?: string | symbol, descriptor?: PropertyDescriptor) => {
    for (const d of decorators) d(target, key!, descriptor!);
  };
}

export function buildDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('HiLabs Careers API')
    .setDescription(
      [
        'PRD v4 & API Contract. Success responses are `{ data, meta }`; errors are RFC 9457 `application/problem+json`.',
        '',
        '**Testing here:** call `POST /auth/login` (or activate an account). The access token from the response is',
        'applied to Authorize automatically, and the refresh cookie is stored by the browser, so `POST /auth/refresh` works too.',
        'Access tokens last 10 minutes; call refresh to get a new one.',
      ].join('\n'),
    )
    .setVersion('1')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'bearer')
    .addSecurityRequirements('bearer')
    .build();

  const doc = SwaggerModule.createDocument(app, config);
  // Public routes opt out of the global bearer requirement so the UI shows no lock on them.
  for (const path of Object.values(doc.paths)) {
    for (const op of Object.values(path) as Array<Record<string, unknown>>) {
      if (op && typeof op === 'object' && op[PUBLIC_EXTENSION]) {
        op.security = [];
        delete op[PUBLIC_EXTENSION];
      }
    }
  }
  return doc;
}

/**
 * Serves Swagger UI at /api/docs and the spec at /api/docs-json.
 * Call before the global helmet() so the docs page gets a CSP without upgrade-insecure-requests,
 * which would otherwise turn the UI's http://localhost calls into https.
 */
export function setupSwagger(app: INestApplication): void {
  const docsHelmet = helmet({ contentSecurityPolicy: false });
  app.use(`/${DOCS_PATH}`, (req: Request, res: Response, next: NextFunction) => docsHelmet(req, res, next));

  SwaggerModule.setup(DOCS_PATH, app, () => buildDocument(app), {
    customSiteTitle: 'HiLabs Careers API',
    swaggerOptions: {
      persistAuthorization: true,
      displayRequestDuration: true,
      tryItOutEnabled: true,
      // Runs in the browser: picks the access token out of login/refresh/activation responses.
      responseInterceptor: (res: { body?: { data?: { accessToken?: string } } }) => {
        const token = res?.body?.data?.accessToken;
        const ui = (globalThis as unknown as { ui?: { preauthorizeApiKey(name: string, value: string): void } }).ui;
        if (token && ui) ui.preauthorizeApiKey('bearer', token);
        return res;
      },
    },
  });
}

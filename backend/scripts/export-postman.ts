/**
 * Writes a Postman collection (v2.1) generated from the OpenAPI document that backs Swagger UI.
 *
 *   npm run postman:export        → postman/hilabs-careers.postman_collection.json
 *
 * Import that file in Postman (File → Import). Re-run after adding endpoints and re-import (Replace).
 */
import 'reflect-metadata';
import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { OpenAPIObject } from '@nestjs/swagger';
import { AppModule } from '../src/app.module';
import { buildDocument } from '../src/common/http/openapi';

type Schema = {
  type?: string;
  format?: string;
  minimum?: number;
  properties?: Record<string, Schema>;
  items?: Schema;
  enum?: unknown[];
  anyOf?: Schema[];
  nullable?: boolean;
};
type Operation = {
  summary?: string;
  description?: string;
  tags?: string[];
  security?: unknown[];
  parameters?: Array<{ name: string; in: string; required?: boolean; description?: string }>;
  requestBody?: { content?: Record<string, { schema?: Schema }> };
};

const API_PREFIX = '/api/v1';
const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;

/** Values every request can reference; each body field and path param becomes {{itsName}}. */
const VARIABLES: Record<string, { value: string; description: string }> = {
  baseUrl: { value: 'http://localhost:4000/api/v1', description: 'API root' },
  accessToken: { value: '', description: 'Set automatically from login, refresh and activation responses' },
  email: { value: 'you@example.com', description: 'Account email for login and email-based requests' },
  password: { value: '', description: 'Current password' },
  currentPassword: { value: '{{password}}', description: 'Password change: the current password' },
  newPassword: { value: '', description: 'At least 12 characters and not a known breached password' },
  token: { value: '', description: 'One-time token from an email link (reset, verification, activation)' },
  etag: { value: '', description: 'Set automatically from the last ETag header; sent as If-Match' },
};

// Runs after every request: keeps {{accessToken}} and {{etag}} current, and saves new ids
// (companyId, jobId, fileId, ...) so the next request can use them without copy-paste.
const SAVE_TOKEN_SCRIPT = [
  "const etag = pm.response.headers.get('ETag');",
  "if (etag) pm.collectionVariables.set('etag', etag);",
  'try {',
  '  const body = pm.response.json();',
  '  const data = body && body.data;',
  '  if (data && data.accessToken) {',
  "    pm.collectionVariables.set('accessToken', data.accessToken);",
  "    console.log('accessToken saved');",
  '  }',
  "  if (data && !Array.isArray(data) && pm.request.method === 'POST' && pm.response.code === 201) {",
  '    Object.keys(data).filter((k) => /Id$/.test(k) && typeof data[k] === "string").forEach((k) => {',
  '      pm.collectionVariables.set(k, data[k]);',
  "      console.log(k + ' saved');",
  '    });',
  '  }',
  '} catch (e) { /* non-JSON or empty (204) response */ }',
];

const SAMPLE_DEADLINE = new Date(Date.now() + 30 * 86_400_000).toISOString().replace(/\.\d{3}Z$/, 'Z');

/**
 * A ready-to-send sample for one body field: credentials, tokens and ids become {{variables}}
 * (filled automatically as you go), everything else gets a plain example value to edit.
 */
function exampleValue(name: string, schema: Schema | undefined): unknown {
  const s = schema?.anyOf?.find((x) => x.type !== 'null') ?? schema;
  if (VARIABLES[name]) return `{{${name}}}`;
  if (s?.type === 'object') return exampleBody(s);
  if (s?.type === 'array') {
    const singular = name.endsWith('Ids') ? name.slice(0, -1) : name;
    return [exampleValue(singular, s.items)];
  }
  if (s?.enum?.length) return s.enum[0];
  if (s?.type === 'integer' || s?.type === 'number') return s.minimum && s.minimum > 0 ? s.minimum : name === 'batchYear' ? 2027 : 0;
  if (s?.type === 'boolean') return false;
  if (s?.format === 'uuid' || /Id$/.test(name)) {
    VARIABLES[name] ??= { value: '', description: `Saved automatically when a response returns ${name}` };
    return `{{${name}}}`;
  }
  if (name === 'currency' || name === 'expectedSalaryCurrency') return 'INR';
  if (s?.format === 'email') return 'someone@example.com';
  if (s?.format === 'date') return '2025-01-15';
  if (s?.format === 'date-time') return SAMPLE_DEADLINE;
  if (s?.format === 'uri') return 'https://example.com';
  return `Example ${name.replace(/([A-Z])/g, ' $1').toLowerCase()}`;
}

function exampleBody(schema: Schema): Record<string, unknown> {
  return Object.fromEntries(Object.entries(schema.properties ?? {}).map(([k, v]) => [k, exampleValue(k, v)]));
}

function toRequest(path: string, method: string, op: Operation) {
  const relative = path.startsWith(API_PREFIX) ? path.slice(API_PREFIX.length) : path;
  const segments = relative.split('/').filter(Boolean).map((s) => s.replace(/^\{(.+)\}$/, ':$1'));
  const pathVars = (op.parameters ?? [])
    .filter((p) => p.in === 'path')
    .map((p) => {
      if (!VARIABLES[p.name]) VARIABLES[p.name] = { value: '', description: `Path parameter "${p.name}"` };
      return { key: p.name, value: `{{${p.name}}}`, description: p.description };
    });
  const query = (op.parameters ?? [])
    .filter((p) => p.in === 'query')
    .map((p) => ({ key: p.name, value: '', description: p.description, disabled: !p.required }));
  const headers = (op.parameters ?? [])
    .filter((p) => p.in === 'header')
    .map((p) => ({
      key: p.name,
      value: p.name === 'Idempotency-Key' ? '{{$guid}}' : p.name === 'If-Match' ? '{{etag}}' : '',
      description: p.description,
    }));
  const schema = op.requestBody?.content?.['application/json']?.schema;
  const isPublic = Array.isArray(op.security) && op.security.length === 0;

  return {
    name: op.summary ?? `${method.toUpperCase()} ${relative}`,
    request: {
      method: method.toUpperCase(),
      description: [op.description, isPublic ? '_Public: no access token needed._' : '_Requires {{accessToken}}._']
        .filter(Boolean)
        .join('\n\n'),
      ...(isPublic ? { auth: { type: 'noauth' } } : {}),
      header: [...(schema ? [{ key: 'Content-Type', value: 'application/json' }] : []), ...headers],
      url: {
        raw: `{{baseUrl}}/${segments.join('/')}`,
        host: ['{{baseUrl}}'],
        path: segments,
        ...(pathVars.length ? { variable: pathVars } : {}),
        ...(query.length ? { query } : {}),
      },
      ...(schema
        ? { body: { mode: 'raw', raw: JSON.stringify(exampleBody(schema), null, 2), options: { raw: { language: 'json' } } } }
        : {}),
    },
  };
}

function toCollection(doc: OpenAPIObject) {
  const folders = new Map<string, ReturnType<typeof toRequest>[]>();
  for (const [path, item] of Object.entries(doc.paths)) {
    for (const method of METHODS) {
      const op = (item as Record<string, Operation | undefined>)[method];
      if (!op) continue;
      const tag = op.tags?.[0] ?? 'Other';
      if (!folders.has(tag)) folders.set(tag, []);
      folders.get(tag)!.push(toRequest(path, method, op));
    }
  }

  return {
    info: {
      name: doc.info.title,
      description: doc.info.description,
      schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    },
    auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{accessToken}}', type: 'string' }] },
    event: [{ listen: 'test', script: { type: 'text/javascript', exec: SAVE_TOKEN_SCRIPT } }],
    variable: Object.entries(VARIABLES).map(([key, v]) => ({ key, value: v.value, description: v.description })),
    item: [...folders].map(([name, item]) => ({ name, item })),
  };
}

async function main(): Promise<void> {
  process.env.WORKERS = 'off';
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  try {
    app.setGlobalPrefix('api/v1');
    await app.init();
    const collection = toCollection(buildDocument(app));
    const dir = join(__dirname, '..', 'postman');
    mkdirSync(dir, { recursive: true });
    const file = join(dir, 'hilabs-careers.postman_collection.json');
    writeFileSync(file, JSON.stringify(collection, null, 2) + '\n');
    const count = collection.item.reduce((n, f) => n + f.item.length, 0);
    console.log(`Wrote ${count} requests in ${collection.item.length} folders to ${file}`);
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

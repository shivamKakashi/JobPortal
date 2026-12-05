import { z } from 'zod';

const bool = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true');

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  FRONTEND_ORIGIN: z.url(),
  FRONTEND_BASE_URL: z.url(),

  DATABASE_URL: z.string().min(1),
  DATABASE_POOL_MAX: z.coerce.number().int().positive().default(10),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  CURSOR_SECRET: z.string().min(32, 'CURSOR_SECRET must be at least 32 characters'),
  JWT_ISSUER: z.string().min(1),
  JWT_AUDIENCE: z.string().min(1),
  COOKIE_SECURE: bool.default(true),
  BREACHED_PASSWORD_CHECK: bool.default(true),
  // Swagger UI at /api/docs. Defaults to on outside production.
  SWAGGER_ENABLED: bool.optional(),

  EMAIL_PROVIDER: z.enum(['console', 'resend']).default('console'),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().min(3),
  EMAIL_DAILY_CAP: z.coerce.number().int().positive().default(100),

  // Files (PRD §8.7). `local` keeps bytes on disk and signs URLs served by this API (development/tests).
  STORAGE_PROVIDER: z.enum(['r2', 'local']).default('local'),
  LOCAL_STORAGE_DIR: z.string().default('.storage'),
  // Public origin of this API, no path or trailing slash. Used for `local` storage URLs and as the
  // OAuth issuer for MCP connectors (Claude, ChatGPT). Defaults to http://localhost:<PORT>.
  API_PUBLIC_URL: z.url().optional(),
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET: z.string().optional(),

  // `none` marks every file CLEAN after the type checks; production should run ClamAV.
  VIRUS_SCANNER: z.enum(['clamav', 'none']).default('none'),
  CLAMAV_HOST: z.string().default('127.0.0.1'),
  CLAMAV_PORT: z.coerce.number().int().positive().default(3310),

  // Testing only: GET /dev/mailbox returns emailed tokens for @hilabs-careers.test addresses.
  DEV_MAILBOX: bool.default(false),
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | undefined;

export function env(): Env {
  if (cached) return cached;
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  if (parsed.data.EMAIL_PROVIDER === 'resend' && !parsed.data.RESEND_API_KEY) {
    throw new Error('RESEND_API_KEY is required when EMAIL_PROVIDER=resend');
  }
  const d = parsed.data;
  if (d.STORAGE_PROVIDER === 'r2' && !(d.R2_ACCOUNT_ID && d.R2_ACCESS_KEY_ID && d.R2_SECRET_ACCESS_KEY && d.R2_BUCKET)) {
    throw new Error('R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET are required when STORAGE_PROVIDER=r2');
  }
  if (d.DEV_MAILBOX && d.NODE_ENV === 'production') {
    throw new Error('DEV_MAILBOX must not be enabled in production');
  }
  cached = parsed.data;
  return cached;
}

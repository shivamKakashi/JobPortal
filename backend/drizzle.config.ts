import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema/index.ts',
  out: './src/db/migrations',
  // Migrations need a session connection (Supabase "Direct" or session pooler on 5432),
  // not the transaction pooler.
  dbCredentials: { url: process.env.DATABASE_MIGRATION_URL ?? process.env.DATABASE_URL! },
  migrations: { table: '__drizzle_migrations', schema: 'public' },
  casing: 'snake_case',
  strict: true,
  verbose: true,
});

/**
 * Removes everything the Postman E2E flow created (see postman/E2E-README.md).
 *
 *   npm run db:cleanup-test            → dry run: counts per table, deletes nothing
 *   npm run db:cleanup-test -- --yes   → deletes, in one transaction
 *
 * Test data is recognised by: users at hilabs-careers.test (or a subdomain), companies named
 * "TEST …", programs coded "TEST…", skills named "Test … <runId>" and "test-*" uploads.
 * Audit-log rows are kept on purpose: they are the history.
 */
import 'reflect-metadata';
import 'dotenv/config';
import { sql } from 'drizzle-orm';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { createStorage } from '../src/modules/files/storage';

const TEST_USERS = sql`(select id from users where email like '%@hilabs-careers.test' or email like '%.hilabs-careers.test')`;
const TEST_COMPANIES = sql`(select id from companies where name like 'TEST %')`;
const TEST_PROGRAMS = sql`(select id from programs where code like 'TEST%')`;
const TEST_SKILLS = sql`(select id from skills where name ~ '^Test [A-Za-z]+ [0-9a-z]{6,10}$')`;
const TEST_FILES = sql`(select id from files where owner_user_id in ${TEST_USERS} or filename like 'test-%')`;

/** Deletion order respects foreign keys; children cascade where the schema says so. */
const STEPS: Array<{ label: string; count: ReturnType<typeof sql>; del: ReturnType<typeof sql> }> = [
  step('applications', sql`from applications where company_id in ${TEST_COMPANIES} or student_user_id in ${TEST_USERS}`),
  step('reapply_grants', sql`from reapply_grants where student_user_id in ${TEST_USERS} or job_id in (select id from jobs where company_id in ${TEST_COMPANIES})`),
  step('jobs', sql`from jobs where company_id in ${TEST_COMPANIES}`),
  {
    // companies.registration_invitation_id ↔ invitations.company_id point at each other; unlink first.
    label: 'company ↔ invitation links (unlinked)',
    count: sql`select count(*)::int as n from companies where id in ${TEST_COMPANIES} and registration_invitation_id is not null`,
    del: sql`update companies set registration_invitation_id = null where id in ${TEST_COMPANIES}`,
  },
  step('company_registration_invitations', sql`from company_registration_invitations where company_id in ${TEST_COMPANIES} or contact_email like '%hilabs-careers.test'`),
  step('companies (+ domains, memberships, HR invitations)', sql`from companies where id in ${TEST_COMPANIES}`),
  step('student_allowlist_entries', sql`from student_allowlist_entries where email like '%hilabs-careers.test' or program_id in ${TEST_PROGRAMS} or import_id in (select id from student_email_imports where file_id in ${TEST_FILES})`),
  step('student_email_imports', sql`from student_email_imports where file_id in ${TEST_FILES}`),
  step('talent_profile_views', sql`from talent_profile_views where student_user_id in ${TEST_USERS} or viewer_user_id in ${TEST_USERS}`),
  step('resume_parses', sql`from resume_parses where file_id in ${TEST_FILES}`),
  {
    // A real company should never be left pointing at a deleted test HiLabs HR.
    label: 'companies assigned to test HiLabs HR (unassigned)',
    count: sql`select count(*)::int as n from companies where assigned_portal_hr_id in ${TEST_USERS}`,
    del: sql`update companies set assigned_portal_hr_id = null where assigned_portal_hr_id in ${TEST_USERS}`,
  },
  step('email_outbox', sql`from email_outbox where to_email like '%hilabs-careers.test'`),
  step('users (+ profiles, resumes, sessions, tokens, notifications)', sql`from users where id in ${TEST_USERS}`),
  step('files', sql`from files where id in ${TEST_FILES}`),
  step('programs', sql`from programs where id in ${TEST_PROGRAMS}`),
  step('skills', sql`from skills where id in ${TEST_SKILLS}`),
];

function step(label: string, from: ReturnType<typeof sql>) {
  return { label, count: sql`select count(*)::int as n ${from}`, del: sql`delete ${from}` };
}

async function main(): Promise<void> {
  const apply = process.argv.includes('--yes');
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const client = postgres(url, { prepare: false, max: 1, onnotice: () => undefined });
  const db = drizzle(client);
  try {
    // Storage keys first, while the file rows still exist.
    const keys = (await db.execute(sql`select storage_key from files where id in ${TEST_FILES}`)) as unknown as Array<{ storage_key: string }>;

    console.log(apply ? 'Deleting Postman E2E test data:' : 'Dry run (nothing deleted). Test data found:');
    let total = 0;
    for (const s of STEPS) {
      const [row] = (await db.execute(s.count)) as unknown as Array<{ n: number }>;
      total += row.n;
      console.log(`  ${String(row.n).padStart(5)}  ${s.label}`);
    }
    console.log(`  ${String(keys.length).padStart(5)}  stored files`);
    if (!apply) {
      console.log(total ? '\nRun again with --yes to delete.' : '\nNothing to clean up.');
      return;
    }

    await db.transaction(async (tx) => {
      // Runs as HiLabs Admin so the DB triggers accept the changes; audit rows say who did it.
      await tx.execute(sql`select set_config('app.role', 'MASTER_ADMIN', true), set_config('app.override', 'on', true)`);
      for (const s of STEPS) await tx.execute(s.del);
    });

    const storage = createStorage();
    let removed = 0;
    for (const k of keys) {
      await storage.delete(k.storage_key).then(() => removed++, () => undefined);
    }
    console.log(`\nDone. ${total} rows and ${removed} stored files removed.`);
  } finally {
    await client.end({ timeout: 5 });
  }
}

main().catch((err) => {
  const cause = (err as { cause?: { message?: string } }).cause?.message;
  console.error(err instanceof Error ? err.message : err, cause ? `
  cause: ${cause}` : '');
  process.exit(1);
});

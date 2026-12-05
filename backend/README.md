# HiLabs Careers API

NestJS + Drizzle ORM on Supabase Postgres, files on Cloudflare R2, email through Resend. Implements every endpoint in PRD v4.1 & API Contract §7 (P0, P1 and P2), including the v4.1 oversight and company-wide applicant endpoints (docs/HiLabs Careers — PRD v4.1 & API Contract.html).

## Setup

```bash
npm install
cp .env.example .env          # fill in Supabase URLs and secrets
npm run db:migrate            # applies src/db/migrations (schema, triggers, RLS lock-down, P1/P2 tables)
SEED_MASTER_ADMIN_EMAIL=you@hilabs.in SEED_MASTER_ADMIN_NAME="Your Name" npm run seed:admin
npm run dev                   # http://localhost:4000/api/v1
```

With `EMAIL_PROVIDER=console`, emails (and their links) are printed to the server log.

Swagger UI: http://localhost:4000/api/docs (spec at `/api/docs-json`). It is on by default outside production; set `SWAGGER_ENABLED=true|false` to override. Request bodies and query parameters are generated from the Zod schemas (`@ApiZodBody`, `@ApiZodQuery`). Signing in through the UI applies the access token to Authorize automatically.

Postman: `npm run postman:export` writes `postman/hilabs-careers.postman_collection.json` from the same spec. Import it, fill in `email` / `password` (or `token` for a link), and send **Sign in**. After every response the collection saves `{{accessToken}}`, `{{etag}}` (sent as `If-Match`) and any new ids (`companyId`, `jobId`, `fileId`, …). `Idempotency-Key` is a fresh `{{$guid}}` per send. Re-run the export and re-import (Replace) after adding endpoints.

End-to-end run: `npm run postman:flow` builds `postman/hilabs-careers.e2e-flow.postman_collection.json`, an ordered run of the whole API with assertions. It reads emailed links from `GET /dev/mailbox` (only when `DEV_MAILBOX=true`, never in production, only for `@hilabs-careers.test` addresses). `npm run db:cleanup-test -- --yes` removes everything it created. See [postman/E2E-README.md](postman/E2E-README.md).

Supabase: use the **transaction pooler (6543)** for `DATABASE_URL` and the **session pooler (5432)** for `DATABASE_MIGRATION_URL`. Supabase Auth is not used. Auth follows PRD §6.1 and lives in this API. RLS is enabled on every table with no policies, so the public Data API can read nothing; the API connects as the table owner.

### Files and virus scanning

| Variable | Default | Meaning |
| --- | --- | --- |
| `STORAGE_PROVIDER` | `local` | `r2` uses Cloudflare R2 (needs the four `R2_*` variables). `local` keeps bytes in `LOCAL_STORAGE_DIR` and signs URLs served by this API, for development and tests. |
| `API_PUBLIC_URL` | `http://localhost:$PORT` | Origin used in `local` signed URLs. |
| `VIRUS_SCANNER` | `none` | `clamav` streams every upload to clamd at `CLAMAV_HOST:CLAMAV_PORT`. `none` only runs the size and magic-byte type checks. Use `clamav` in production. |

The R2 bucket needs a CORS rule that allows `PUT` and `GET` from the frontend origin (browsers upload straight to the signed URL).

## Layout

| Path | What |
| --- | --- |
| `src/common/` | Cross-cutting PRD §6 conventions: envelopes, RFC 9457 errors (§9 registry), Zod validation, signed cursors and keyset paging, ETag/If-Match, Idempotency-Key, rate limits, auth guard, company access checks, audit helper |
| `src/db/schema/` | Drizzle schema |
| `src/db/migrations/` | `0000` tables; `0001` triggers (state machines, last admin, staff-only checks, audit log, RLS); `0002` P1/P2 tables and seed feature flags |
| `src/modules/auth` | §7.1 login, sessions, passwords, verification, activation |
| `src/modules/allowlist` | §7.2 student signup, allowlist, CSV imports (worker), programs, student accounts |
| `src/modules/companies` | §7.3–7.4 both onboarding routes, decisions, suspension, permissions, team, HR invitations, domains |
| `src/modules/files` | §7.5 two-phase uploads, type check + virus scan (worker), signed downloads |
| `src/modules/students` | §7.6 profile, weighted completion, sections, skills catalog, resumes, resume parsing (P2) |
| `src/modules/jobs` | §7.7 search, company jobs, saved jobs, qualification label, deadline/reminder worker |
| `src/modules/applications` | §7.6/§7.8 applying, withdrawals, reapply grants, recruiter pipeline, notes, bulk moves, talent search, invite to apply, match score (P2) |
| `src/modules/notifications` | §7.9 in-app list, read state, email preferences |
| `src/modules/admin` | §7.10 staff, assignment, platform settings, audit log, overrides, feature flags, metrics, search filters, support messages |

### Background workers

All run inside the API process, poll the database, and are switched off with `WORKERS=off`.

| Worker | Every | Does |
| --- | --- | --- |
| Outbox | 5 s | Sends queued email under the daily cap, security mail first |
| File scan | 2 s | Magic-byte type check + virus scan; READY or REJECTED (uploader notified) |
| Allowlist import | 3 s | Parses uploaded CSVs into allowlist entries with a per-row report |
| Job deadlines | 60 s | Closes jobs at their deadline; 48-hour reminders for saved jobs |

### Feature flags (`/admin/feature-flags`)

`invite_to_apply` and `bulk_stage_moves` start on; `resume_parsing`, `ai_match_score` and `support_messages` (the P2 features) start off. A switched-off feature answers 404. Flag changes take up to 15 seconds to apply.

## Conventions for new endpoints

- Validate with `@Body(new ZodPipe(Schema))` using `z.strictObject` (unknown properties → 422). PATCH schemas must not carry `.default()`s: Zod keeps defaults inside `.partial()` and would overwrite stored values.
- Path ids go through `UuidPipe` (a malformed id is a 404).
- Resource-creating POST → add `@Idempotent()`.
- Versioned resource PATCH/PUT → `@ApiIfMatch()`, `parseIfMatch(ifMatch, id)` and `UPDATE … WHERE version = $expected`, then `setEtag`.
- Company-scoped routes call `CompanyAccessService.resolve(...)` (non-members get 404, wrong role 403).
- All writes go through `dbs.tx(...)` so triggers see `app.user_id` / `app.role` and write audit rows; use `audit(...)` for decisions that carry a reason.
- Throw `new AppError('CODE')`; never hand-craft error bodies.
- Lists return `new Page(items, nextCursor)`; use `Keyset` for cursor paging.
- In correlated `sql` subqueries, qualify the outer column by hand when the outer query has no join: Drizzle leaves columns unqualified there.

## Before production

- The rate limiter is in-memory. Move it to Redis or Postgres before running more than one instance.
- Run ClamAV (`VIRUS_SCANNER=clamav`) and R2 (`STORAGE_PROVIDER=r2`).
- Concurrent refreshes of the same session count as token reuse (PRD §6.1), so the frontend must run only one refresh at a time across tabs.
- Talent search scores up to 3,000 candidate profiles per request in memory (completion is never stored, PRD §4). Fine for campus scale; add a cached score column before that grows much larger.
- Resume parsing extracts text from text-based PDFs and DOCX files; scanned (image-only) resumes return `NO_TEXT` until OCR is added.

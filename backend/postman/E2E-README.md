# End-to-end test run in Postman

`hilabs-careers.e2e-flow.postman_collection.json` tests the whole API **in order** against your running server and your real database. It has 17 folders and 169 requests, and every request checks its own results. It starts from your existing HiLabs Admin and creates everything else itself: a program, skills, two students, two companies, an HR, a job, applications and a test HiLabs HR.

## 1. Prepare `.env` (in `backend/`)

```
DEV_MAILBOX=true          # lets the run read emailed links from GET /api/v1/dev/mailbox
EMAIL_PROVIDER=console    # test addresses are fake; don't send them through Resend
```

Restart the server with `npm run dev`. The mailbox only answers for `@hilabs-careers.test` addresses (a reserved domain that can never receive real mail), and it refuses to start when `NODE_ENV=production`. Turn it off again after testing.

## 2. Import into Postman

1. **Import** both files from `backend/postman/`:
   - `hilabs-careers.e2e-flow.postman_collection.json`
   - `hilabs-careers.e2e.postman_environment.json`
2. Select the environment **HiLabs Careers — local (E2E)** and fill in:
   - `adminEmail`: your HiLabs Admin, for example `admin@your-domain.com`
   - `adminPassword`: its password (stored as a secret on your machine only)
   - `baseUrl`: `http://localhost:4000/api/v1` (already set)

## 3. Run it

Open the collection, click **Run**, keep the order as listed, and start the run. It takes under a minute. Some steps wait and retry on their own (virus scan, CSV import, feature-flag cache); that's expected.

| Folder | What it checks |
|---|---|
| 00 Setup | Health check, admin sign-in, a new run id (every record from this run includes it) |
| 01 Catalog | Test program and 6 test skills; duplicates → 409 |
| 02 Allowlist import | CSV upload → scan → import → report (3 added, 1 duplicate, 1 invalid) → filters |
| 03 Student signup | Signup link from the mailbox, account creation, refresh rotation, link reuse → 410 |
| 04 Student profile | ETag rules (428/412), unknown fields (422), sections, skills, resume upload, completion 95% / 65% |
| 05 Company (HiLabs creates it) | Route B, activation link, company edit with If-Match, domain verification |
| 06 Company HR | Invite, accept, approve, HR sign-in, last-admin protection |
| 07 Company (invitation link) | Route A, review, approve, decide twice → 409 |
| 08 Jobs | Draft → publish, search and filters, detail, save |
| 09 Applying | Apply, idempotent replay, key reuse → 422, duplicate → 409 |
| 10 Recruiter pipeline | Qualification and re-qualification, stage moves with If-Match, notes, bulk move |
| 11 Withdraw and reapply | Withdraw, 90-day cooldown → 409, HiLabs grant, reapply |
| 12 Talent search | Skill filter, threshold, public profile without contact details, invite to apply |
| 13 Notifications | Unread count, list, mark read, preferences |
| 14 HiLabs admin | Test HiLabs HR, assignment, scoped audit log, settings and flags (restored), override |
| 15 Account | Sessions, password reset through the mailbox (test student only) |
| 16 Suspension | Suspend → jobs hidden and members signed out → reactivate |

**What it changes on your real data:**
- It only creates records marked with the run id.
- Platform settings and feature flags are read first and put back exactly as they were.
- Your admin account only signs in; its password and status are never changed.

## 4. Clean up

From `backend/`:

```bash
npm run db:cleanup-test            # dry run: shows what would be deleted
npm run db:cleanup-test -- --yes   # deletes it all in one transaction
```

The script removes:
- every `@hilabs-careers.test` user and everything they own
- `TEST …` companies
- `TEST…` programs
- `Test … <runId>` skills
- `test-*` uploads, including the stored files

Audit-log rows are kept as history.

## Troubleshooting

| Problem | What to do |
|---|---|
| `00.2 Admin signs in` fails | Check `adminEmail` and `adminPassword` in the environment. Five wrong tries lock the account for 15 minutes. |
| Mailbox steps return 404 forever | `DEV_MAILBOX=true` is missing, or the server wasn't restarted after adding it. |
| `429 RATE_LIMIT_EXCEEDED` on signup or password reset | Signup and reset allow 5 per hour per IP. Each run uses 3. Restart the server between back-to-back runs (the limiter is in memory). |
| Completion or talent checks fail | Platform settings must still be at the defaults: apply 50, talent search 80. |
| Bulk move or invite-to-apply shows "skipped" | Those feature flags are off; the run treats that as a pass. |

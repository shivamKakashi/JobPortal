# Deployment: GitHub, CI/CD, staging and production

HiLabs Careers runs on free tiers:

| Piece | Service | Staging | Production |
|---|---|---|---|
| Site (Next.js) | Vercel Hobby, one project per environment | `staging-careers.<domain>` | `careers.<domain>` |
| API (NestJS) | Render free web service (Docker), one per environment | `staging-careers-api.<domain>` | `careers-api.<domain>` |
| Database | Supabase free (2 projects) | existing project | new project |
| Files | Cloudflare R2 | bucket `hilabs-careers-staging` | bucket `hilabs-careers-prod` |
| Email | Resend | own API key | own API key |
| Uptime | UptimeRobot free | none | 5-minute check |

The site and the API must be subdomains of the same domain. The refresh cookie is `SameSite=Strict`, so a site on `*.vercel.app` calling an API on `*.onrender.com` would sign the user out on every reload.

## How a change ships

```
pull request ──► CI (Backend, Frontend, Backend image)       must pass to merge
merge to main ──► CI ──► Staging ──► [you approve] ──► Production
```

**CI** (`.github/workflows/ci.yml`)
- **Backend:** typecheck, build, unit tests, a check that `src/db/schema` has no changes missing a migration, and every migration applied to an empty Postgres 16.
- **Frontend:** lint, build, typecheck.
- **Backend image:** a Docker build of `backend/Dockerfile`.

**Each deploy** (`.github/workflows/deploy.yml` → `.github/actions/deploy`) does, in order:
1. Applies new migrations to that environment's database (`drizzle-kit migrate`).
2. Tells Render to deploy that exact commit, then waits until it is live.
3. Builds the site with that Vercel project's env vars and deploys it.
4. Checks `GET /api/v1/health/ready` and the site's home page.

Production uses the same commit that went to staging, and only starts after you click **Review deployments → Approve** on the run's page.

**Migration rule:** migrations run while the old API version is still serving, so each migration must keep it working.
- To remove or rename a column, first ship code that no longer uses it.
- Drop the column in a later release.

## Rolling back
- **API:** Render → service → Events/Deploys → pick the previous deploy → **Rollback**.
- **Site:** Vercel → project → Deployments → previous deployment → **Promote**. Takes a few seconds; no rebuild.
- **Database:** write a new migration that undoes the change. Drizzle has no "down" migrations.

To redeploy without a code change: Actions → Deploy → **Run workflow** on `main`.

---

## One-time setup

You do these steps in each provider's dashboard. Keep every value in a password manager. None of them go into the repo.

### 1. GitHub
1. Create a **public** repository with no README, .gitignore or licence; the repo already has them.
2. Push the code from the project folder:
   ```
   git branch -m master main
   git remote add origin https://github.com/<you>/<repo>.git
   git push -u origin main
   ```
   The first push runs the Deploy workflow. Its staging job fails until steps 2–8 are done; that is expected.
3. Settings → **Environments**:
   - Create `staging`.
   - Create `production`. Tick **Required reviewers** and add yourself. Under **Deployment branches and tags**, choose *Selected branches* → `main`.
4. Settings → **Branches** → Add rule for `main`:
   - Require a pull request before merging.
   - Require status checks: `Backend`, `Frontend`, `Backend image`. They appear in the list after the first PR runs CI.

### 2. Supabase
- **Staging:** your current project.
- **Production:** create a new project in the region you will pick on Render (e.g. Singapore for India).

For each project, open **Connect** and copy two URLs:
- **Transaction pooler** (port 6543) → the API's `DATABASE_URL`
- **Session pooler** (port 5432) → `DATABASE_MIGRATION_URL`, used by GitHub

Free projects pause after 7 days with no traffic. Production stays active because of the uptime check. Staging may need **Restore project** after a quiet week.

### 3. Cloudflare R2
1. Create buckets `hilabs-careers-staging` and `hilabs-careers-prod`.
2. **Manage R2 API Tokens** → create one token per bucket: *Object Read & Write*, limited to that bucket. Copy the Access Key ID and Secret.
3. Delete the old token whose keys were shared earlier.
4. In each bucket: Settings → **CORS policy**. Use the site origin of that environment:
   ```json
   [
     {
       "AllowedOrigins": ["https://careers.<domain>"],
       "AllowedMethods": ["GET", "PUT"],
       "AllowedHeaders": ["content-type"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

### 4. Resend
- Create two API keys (*Sending access*, limited to your domain): one for staging, one for production.
- `EMAIL_FROM` must use the verified domain, e.g. `HiLabs Careers <no-reply@<domain>>`. `onboarding@resend.dev` only delivers to your own address.

### 5. Render (API)
For each environment: **New → Web Service** → *Public Git repository* → your repo URL. Then set:

| Setting | Value |
|---|---|
| Name | `hilabs-careers-api-staging` / `hilabs-careers-api` |
| Language | Docker |
| Branch | `main` |
| Root Directory | `backend` |
| Region | the same as Supabase |
| Instance type | Free |
| Health Check Path | `/api/v1/health/live` |
| Auto-Deploy | **Off** (GitHub Actions deploys) |

Then:
- Add the environment variables from the table below.
- Settings → **Custom Domains**: add `staging-careers-api.<domain>` or `careers-api.<domain>`.
- Copy the service ID (`srv-…`) from the URL.
- Account settings → **API Keys** → create one key; it serves both services.

Free instances sleep after 15 minutes without requests and take about a minute to wake. The UptimeRobot check keeps production awake. Staging sleeps, and its workers pause while it sleeps. Emails are queued in the outbox and go out once it wakes.

### 6. Vercel (site)
Create the two projects from your machine with the CLI. The dashboard only offers projects linked to Git, and CI does the deploying:
```
cd frontend
npx vercel@65 login
npx vercel@65 link --project hilabs-careers-staging
type .vercel\project.json
npx vercel@65 link --project hilabs-careers
type .vercel\project.json
```
- Answer **yes** to creating each project.
- Note `orgId` (the same for both) and each `projectId`. `.vercel/` is gitignored.

Then, in each project on vercel.com:
- Settings → **Environment Variables**: add `NEXT_PUBLIC_API_URL` = `https://staging-careers-api.<domain>/api/v1` (or the production one). Target: *Production*.
- Settings → **Domains**: add `staging-careers.<domain>` or `careers.<domain>`.
- Account settings → **Tokens**: create a token for GitHub Actions.

Vercel Hobby is for non-commercial use. If this site is used commercially, move the projects to Vercel Pro.

### 7. DNS (at your domain's DNS provider)

| Name | Type | Target |
|---|---|---|
| `careers` | CNAME | the target Vercel shows for that domain (e.g. `cname.vercel-dns.com`) |
| `staging-careers` | CNAME | same as above |
| `careers-api` | CNAME | `hilabs-careers-api.onrender.com` (shown in Render) |
| `staging-careers-api` | CNAME | `hilabs-careers-api-staging.onrender.com` |

On Cloudflare, set these records to **DNS only** (grey cloud), so Vercel and Render can issue certificates. That also keeps a single proxy hop in front of the API, so per-IP rate limits see the real client IP.

### 8. GitHub secrets and variables
Settings → Secrets and variables → **Actions**.

**Repository secrets:**

| Secret | Value |
|---|---|
| `RENDER_API_KEY` | Render API key |
| `VERCEL_TOKEN` | Vercel token |
| `VERCEL_ORG_ID` | `orgId` from `.vercel/project.json` |

**Environment secrets and variables** (Settings → Environments → `staging` / `production`):

| Name | Kind | Staging | Production |
|---|---|---|---|
| `DATABASE_MIGRATION_URL` | secret | staging session pooler URL | production session pooler URL |
| `RENDER_SERVICE_ID` | secret | `srv-…` of the staging service | `srv-…` of the production service |
| `VERCEL_PROJECT_ID` | secret | `projectId` of `hilabs-careers-staging` | `projectId` of `hilabs-careers` |
| `API_URL` | variable | `https://staging-careers-api.<domain>` | `https://careers-api.<domain>` |
| `SITE_URL` | variable | `https://staging-careers.<domain>` | `https://careers.<domain>` |

App secrets (JWT, R2, Resend) live only in Render. GitHub only gets what it needs to migrate and deploy.

### 9. First HiLabs Admin in production
Run this once from your machine, in `backend/`, with the production values set in that terminal only:
```
$env:DATABASE_URL="<production transaction pooler URL>"
$env:FRONTEND_BASE_URL="https://careers.<domain>"
$env:SEED_MASTER_ADMIN_EMAIL="you@<domain>"; $env:SEED_MASTER_ADMIN_NAME="Your Name"
npm run seed:admin
```
- Run it after the first production deploy, so the tables exist.
- The script creates the admin and queues the activation email. The production API sends it within a minute.
- The other required variables are read from `backend/.env`. The ones set above override it for that terminal only.
- Close the terminal afterwards.

### 10. UptimeRobot
Create an **HTTP(s)** monitor:
- URL: `https://careers-api.<domain>/api/v1/health/ready`
- Interval: 5 minutes

It keeps the production API and database awake, and it emails you when either is down.

---

## API environment variables (Render)

Generate each secret separately: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.

| Variable | Staging | Production |
|---|---|---|
| `NODE_ENV` | `production` | `production` |
| `FRONTEND_ORIGIN` | `https://staging-careers.<domain>` | `https://careers.<domain>` |
| `FRONTEND_BASE_URL` | same as `FRONTEND_ORIGIN` | same as `FRONTEND_ORIGIN` |
| `DATABASE_URL` | staging transaction pooler (6543) | production transaction pooler (6543) |
| `DATABASE_POOL_MAX` | `5` | `10` |
| `JWT_SECRET` | new random value | different new random value |
| `CURSOR_SECRET` | new random value | different new random value |
| `JWT_ISSUER` | `hilabs-careers-api` | `hilabs-careers-api` |
| `JWT_AUDIENCE` | `hilabs-careers-web` | `hilabs-careers-web` |
| `COOKIE_SECURE` | `true` | `true` |
| `BREACHED_PASSWORD_CHECK` | `true` | `true` |
| `EMAIL_PROVIDER` | `resend` | `resend` |
| `RESEND_API_KEY` | staging key | production key |
| `EMAIL_FROM` | `HiLabs Careers <no-reply@<domain>>` | same |
| `EMAIL_DAILY_CAP` | `100` | `100` |
| `STORAGE_PROVIDER` | `r2` | `r2` |
| `R2_ACCOUNT_ID` | your Cloudflare account ID | same |
| `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | staging bucket token | production bucket token |
| `R2_BUCKET` | `hilabs-careers-staging` | `hilabs-careers-prod` |
| `VIRUS_SCANNER` | `none` | `none` |
| `API_PUBLIC_URL` | `https://staging-careers-api.<domain>` | `https://careers-api.<domain>` |

**Notes:**
- `PORT` is set by Render; don't add it.
- Swagger is off when `NODE_ENV=production`. Set `SWAGGER_ENABLED=true` on staging if you want `/api/docs` there.
- **`API_PUBLIC_URL` must be the API's exact public origin**, with no path and no trailing slash. AI apps that connect over MCP use it as the OAuth issuer, so a mismatch makes sign-in fail. See `docs/mcp.md`.
- **Never set `DEV_MAILBOX` on Render.** The API refuses to start with it in production.
- **Virus scanning:** ClamAV needs about 1 GB of RAM, more than Render's free 512 MB, so uploads get the size and type checks only. To add scanning later:
  1. Run `clamav/clamav` on a small VM (Oracle Cloud's free tier fits).
  2. Set `VIRUS_SCANNER=clamav`, `CLAMAV_HOST` and `CLAMAV_PORT`.

## Site environment variables (Vercel)

| Variable | Staging | Production |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `https://staging-careers-api.<domain>/api/v1` | `https://careers-api.<domain>/api/v1` |

It is baked into the build. After changing it, redeploy: Actions → Deploy → Run workflow.

## Local development
Local development keeps using `backend/.env` and `frontend/.env`, which are never committed. The free plan allows only two Supabase projects, so local development shares the staging database. Use test data there, not real student data.

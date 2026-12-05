# Docker for HiLabs Careers

This document explains how the backend is packaged as a Docker image, what each file does, how to build and run the image locally, and how to set up the same thing for another project.

## 1. What is containerized

| Part | Packaged with Docker? | Where it runs in production |
|---|---|---|
| Backend (NestJS API and its background workers) | **Yes**, `backend/Dockerfile` | Render, as a Docker web service |
| Frontend (Next.js) | No | Vercel, built by Vercel's CLI from `frontend/` |
| Database | No | Supabase (managed Postgres) |
| File storage | No | Cloudflare R2 (managed) |

The frontend has no Dockerfile on purpose. Vercel builds Next.js natively and handles its CDN, so a container would add work without benefit. If you ever need to run the frontend yourself, see section 9.

The backend runs its background workers (email outbox, file scan, CSV import, job deadlines) inside the same process as the API. The container therefore has to be a long-running service. It cannot be a serverless function.

## 2. Files involved

| File | Purpose |
|---|---|
| `backend/Dockerfile` | Recipe for the image: install, build, prune, run |
| `backend/.dockerignore` | Files kept out of the build context |
| `.github/workflows/ci.yml` (job `docker`) | Builds the image on every pull request, without pushing it |
| `.github/actions/deploy/action.yml` and `deploy.yml` | Tell Render to deploy the commit; Render builds the image from `backend/Dockerfile` |
| `backend/package.json`, `backend/package-lock.json` | Dependency list; the lock file pins exact versions |
| `backend/tsconfig.build.json`, `backend/nest-cli.json` | Control what `npm run build` compiles into `dist/` |

## 3. The Dockerfile, line by line

```dockerfile
# syntax=docker/dockerfile:1
```
Selects the modern Dockerfile parser. Harmless, and it enables newer features if needed.

```dockerfile
FROM node:22-bookworm-slim AS build
```
**Stage 1 ("build")** starts from the official Node 22 image on Debian 12 ("bookworm"), in its slim variant. The `AS build` name lets stage 2 copy files out of it.

Why Debian, not Alpine: the `@node-rs/argon2` password-hashing library ships prebuilt native binaries for glibc. Alpine uses musl, and the binary would fail to load, or need a slow compile step.

```dockerfile
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
```
Copies only the two dependency files first, then installs. Docker caches each step. Because the dependency files change far less often than the source, rebuilds after a code-only change skip this slow step. `npm ci` installs exactly what the lock file says and fails if the lock file and `package.json` disagree.

```dockerfile
COPY . .
RUN npm run build && npm prune --omit=dev
```
- `COPY . .` copies the source. `.dockerignore` filters out `node_modules`, `.env` and others (section 4).
- `npm run build` runs `nest build`, which compiles TypeScript from `src/` into `dist/` (see `backend/nest-cli.json`).
- `npm prune --omit=dev` deletes development-only packages (TypeScript, Jest, drizzle-kit and so on) from `node_modules`. The result is the smaller set the running app needs.

```dockerfile
FROM node:22-bookworm-slim
```
**Stage 2 (runtime)** starts again from a clean base image. Nothing from stage 1 is included unless it is copied explicitly. Compilers, source files and dev tools stay behind.

```dockerfile
ENV NODE_ENV=production
WORKDIR /app
```
Sets production mode. NestJS and the config code read `NODE_ENV`; in production, Swagger is off and the migration-only dev module is disabled.

```dockerfile
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
```
Copies the three things the app needs from stage 1:
- `package.json` (Node reads it for the module type)
- `node_modules` (production dependencies only, after the prune)
- `dist` (the compiled JavaScript)

`--chown=node:node` makes the files owned by the non-root user (step below).

```dockerfile
USER node
```
Runs the process as the `node` user that the base image provides. If the app were compromised, the attacker would not get root inside the container.

```dockerfile
EXPOSE 4000
```
Documents the default port. It does not publish the port. The app reads `PORT` from the environment (`src/config/env.ts`, default 4000). Render sets `PORT` itself, usually 10000.

```dockerfile
CMD ["node", "dist/main.js"]
```
The command that runs when the container starts. `dist/main.js` is the entry point produced by `nest build`. `src/main.ts` loads `.env` only when the file exists; in a container, values come from the environment.

### What the image does not contain
- No `.env` file. Secrets are supplied at run time (section 6).
- No source code, tests, Postman files, or `.storage/` local uploads.
- No ClamAV. Virus scanning is turned off in the free-tier setup (`VIRUS_SCANNER=none`).

## 4. `backend/.dockerignore`

The `.dockerignore` file lists paths that are never sent to the build. This matters for three reasons:
- **Speed:** `node_modules` (hundreds of MB) would otherwise be uploaded to the Docker daemon each time.
- **Correctness:** a Windows-built `node_modules` contains binaries that will not run on Linux.
- **Security:** `.env` contains secrets. If it were in the build context it could end up in an image layer, and anyone with the image could read it.

| Entry | Reason |
|---|---|
| `node_modules` | Rebuilt inside the container with `npm ci` |
| `dist` | Rebuilt inside the container |
| `.env`, `.env.*` (but not `.env.example`) | Secrets, supplied at run time |
| `.storage` | Local development uploads |
| `coverage`, `*.log` | Generated output |
| `postman` | Test collections; not needed in production |
| `Dockerfile`, `.dockerignore` | Not needed inside the image |

## 5. How CI uses the image

`ci.yml` contains the job `docker`:

```yaml
- uses: docker/setup-buildx-action@v3
- uses: docker/build-push-action@v6
  with:
    context: backend
    push: false
    cache-from: type=gha
    cache-to: type=gha,mode=max
```

- `context: backend` sends the `backend/` folder to the build, filtered by its `.dockerignore`.
- `push: false` means the image is built and thrown away. This catches broken Dockerfiles on pull requests without publishing anything.
- `cache-from` / `cache-to: type=gha` stores layers in GitHub's cache, so later builds are faster.

Render builds the image from the same Dockerfile, when `deploy.yml` asks it to deploy a commit. Render's service is configured with **Root Directory: `backend`** and **Language: Docker**, which makes it find `backend/Dockerfile`.

## 6. Running the image locally

You need Docker Desktop (Windows, macOS) or Docker Engine (Linux).

**Build** (from the repository root):

```bash
docker build -t hilabs-careers-api:local ./backend
```

`-t` names the image. `./backend` is the build context, the same folder CI uses.

**Run**, passing the variables from a file that you keep outside git:

```bash
docker run --rm -p 4000:4000 --env-file backend/.env.docker hilabs-careers-api:local
```

- `--rm` deletes the container when it stops.
- `-p 4000:4000` makes the container's port 4000 reachable at `localhost:4000`.
- `--env-file` loads `KEY=value` lines into the container's environment. The file is not copied into the image.

`backend/.env.docker` is a copy of `backend/.env` with the values for a container. Two changes matter:
- `DATABASE_URL` must point to a database the container can reach. `localhost` inside a container means the container itself, so use `host.docker.internal` for a database on your machine, or the Supabase URL.
- Set `COOKIE_SECURE=false` only for plain `http://localhost` testing. Keep it `true` everywhere else.

**Check it works:**

```bash
curl http://localhost:4000/api/v1/health/live
curl http://localhost:4000/api/v1/health/ready
```

- `/health/live` returns `{"status":"ok"}` if the process is running.
- `/health/ready` also checks the database. It returns 503 when the database is unreachable.

**Inspect and stop:**

```bash
docker ps                     # running containers
docker logs -f <container>    # follow logs
docker stop <container>       # stop it (the --rm flag removes it)
```

**Check the image size and user:**

```bash
docker images hilabs-careers-api:local
docker run --rm --entrypoint sh hilabs-careers-api:local -c 'id; ls'
```

`id` should show `uid=1000(node)`, not root. `ls` should show only `dist`, `node_modules`, and `package.json`.

## 7. Render setup (production and staging)

Set once per environment, in the Render dashboard:

| Setting | Value |
|---|---|
| Language | Docker |
| Root Directory | `backend` |
| Health Check Path | `/api/v1/health/live` |
| Auto-Deploy | Off (GitHub Actions deploys) |

Environment variables are entered in Render, not in the image. The full list is in `docs/deployment.md`.

Deploys are triggered by `.github/actions/deploy/action.yml`, which calls Render's API with the commit SHA. Render builds the image from that commit, so the image always matches code that passed CI.

## 8. Replicating this on your own project

Use these steps for another NestJS (or any Node) service. Adjust the names.

1. **Make sure the app builds and starts from `dist/`.**
   - `npm run build` must produce a compiled entry point, here `dist/main.js`.
   - Check locally with `NODE_ENV=production node dist/main.js`.

2. **Keep only runtime dependencies in `dependencies`.**
   - Anything the running app imports must be in `dependencies`, not `devDependencies`. Here, `dotenv` was moved there because `main.ts` imports it at startup. A missing module only shows up after the image is built, so test the production install:
     ```bash
     npm ci --omit=dev && node -e "require('./dist/main.js')"
     ```
     (Supply the required environment variables first, or the app will exit with a config error. That error is expected here and proves the modules loaded.)

3. **Pick the base image.**
   - Use `node:<major>-bookworm-slim`, not Alpine, if you use native packages with prebuilt binaries (argon2, sharp, bcrypt, and similar).

4. **Write `Dockerfile`:**
   ```dockerfile
   FROM node:22-bookworm-slim AS build
   WORKDIR /app
   COPY package.json package-lock.json ./
   RUN npm ci
   COPY . .
   RUN npm run build && npm prune --omit=dev

   FROM node:22-bookworm-slim
   ENV NODE_ENV=production
   WORKDIR /app
   COPY --from=build --chown=node:node /app/package.json ./
   COPY --from=build --chown=node:node /app/node_modules ./node_modules
   COPY --from=build --chown=node:node /app/dist ./dist
   USER node
   EXPOSE 4000
   CMD ["node", "dist/main.js"]
   ```

5. **Write `.dockerignore`** next to it, excluding at least `node_modules`, `dist`, `.env*` (with `!.env.example`), and any local storage folder.

6. **Build and run it:**
   ```bash
   docker build -t my-api:local ./backend
   docker run --rm -p 4000:4000 --env-file backend/.env.docker my-api:local
   ```

7. **Add a build check to CI** (the `docker` job in section 5). Use `push: false` on pull requests.

8. **Host it.** On Render, create a Web Service with Language Docker, the correct Root Directory, and a health check path. Set environment variables there, not in the image.

9. **Check the image is not leaking secrets:**
   ```bash
   docker history --no-trunc my-api:local | grep -i secret
   docker run --rm --entrypoint sh my-api:local -c 'ls -la /app'
   ```
   No `.env` file should appear.

## 9. If you containerize the frontend later

The frontend is not containerized now. To do it, you would need:
- `output: 'standalone'` in `frontend/next.config.ts`, which makes Next.js produce a minimal server bundle.
- A two-stage Dockerfile similar to the backend's, copying `.next/standalone`, `.next/static` and `public`, then running `node server.js`.
- `NEXT_PUBLIC_API_URL` passed as a **build argument** (`ARG`), because Next.js bakes `NEXT_PUBLIC_*` values into the JavaScript at build time. A run-time variable would not change the built site.

Keeping the frontend on Vercel avoids all of this, which is why it was left out.

## 10. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `Cannot find module 'dotenv'` (or another package) at start-up | The package is in `devDependencies`, so `npm prune --omit=dev` removed it | Move it to `dependencies` and rebuild |
| `Invalid environment configuration:` listing variables | `--env-file` missing or wrong path | Check the path; variables must be `KEY=value` with no quotes around the whole line |
| `Error: connect ECONNREFUSED 127.0.0.1:5432` | `localhost` inside the container is the container itself | Use `host.docker.internal` (local) or the real database host |
| `exec format error` | Image built for the wrong CPU, e.g. ARM Mac image run on x86 Render | Build with `docker buildx build --platform linux/amd64 ...` |
| `/health/ready` returns 503 | Database not reachable from the container or wrong `DATABASE_URL` | Test the URL from the host first; check Supabase's pooler port (6543 for the app) |
| Build is slow every time | `COPY . .` before `npm ci`, or a missing `.dockerignore` | Keep the two-step copy in section 3 and check `.dockerignore` |
| Container exits immediately | Crash at start-up; the reason is in the logs | `docker logs <container>` |

## 11. Status of this setup

- The Dockerfile and `.dockerignore` are written and the production-only dependency load was tested without Docker.
- **The image has not yet been built on a machine with Docker installed.** Docker is not installed on the development computer. The first CI run (the `docker` job on a pull request) is the first real build. Run the commands in section 6 before relying on it.

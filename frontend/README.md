# HiLabs Careers web app

Next.js 16 (App Router) frontend for the HiLabs Careers API in `../backend`. It follows the HiLabs Careers Figma file: Inter, ink `#18212f`, navy `#101e33`, HiLabs blue `#006fce` on a `#f5f7fa` canvas, rounded corners (cards 12px, buttons 8px, badges 6px), a 240px white sidebar on desktop, a 72px icon rail on tablet and bottom navigation on phones. See `docs/figma-to-code.html` for the frame-by-frame map and PRD v4.1 in `../docs` for the product spec.

## Run it

```bash
cp .env.example .env.local    # NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1
npm install
npm run dev                   # http://localhost:3000
```

The backend must be running, and its `FRONTEND_ORIGIN` and `FRONTEND_BASE_URL` must be `http://localhost:3000` (they are by default). Emailed links (signup, activation, password reset, company and HR invitations) point to this app's pages.

`npm run build` makes a production build; `npm run lint` runs ESLint.

## How it works

- **Sign-in.** The access token is kept in memory only. The refresh token is the API's HttpOnly cookie, so the API and this app must be on the same site (`localhost` in development; `careers.<domain>` and `api.careers.<domain>` in production, PRD §6.1). Refreshes are serialised across tabs with a Web Lock and shared over a BroadcastChannel, because the API treats a rotated refresh token used twice as theft. Users are warned after 15 idle minutes and signed out after 30.
- **Data.** `src/lib/api/client.ts` adds the bearer token, `Idempotency-Key` on creating requests and `If-Match` on versioned edits, retries once after a token refresh, and turns RFC 9457 errors into `ApiError` (the UI switches on `code`). Each feature's `queries.ts` wraps its endpoints in TanStack Query hooks.
- **Uploads.** `src/features/files/lib/transfer.ts` runs the two-phase upload: signed URL, PUT, complete, then poll until the virus scan finishes.
- **Rendering.** Signed-in pages render in the browser, so Cache Components and partial prefetching are off in `next.config.ts`.

## Pages

| Area | Routes |
| --- | --- |
| Public | `/`, `/login`, `/register`, `/register/complete`, `/activate`, `/forgot-password`, `/reset-password`, `/verify-email`, `/company/register`, `/hr/invite` |
| Student | `/dashboard`, `/jobs`, `/jobs/[jobId]`, `/saved`, `/applications`, `/applications/[applicationId]`, `/profile` |
| Company | `/company/[companyId]` overview, `jobs`, `jobs/new`, `jobs/[jobId]` (pipeline and editing), `applications/[applicationId]`, `talent`, `talent/[studentId]`, `team`, `settings` |
| HiLabs staff | `/admin`, `companies`, `companies/new`, `companies/[companyId]`, `invitations`, `students`, `catalog`, `audit`, `staff` and `settings` (HiLabs Admin only) |
| Everyone | `/notifications`, `/settings`, `/oauth/consent` |

## Code layout

`src/app` holds routes only, and each page renders one screen from `src/features/<area>`. A feature keeps its `api.ts`, `types.ts`, `queries.ts`, `components/` and `lib/` together. `src/components/ui` and `src/components/layout` are the shared design system and app frame. URLs, navigation and env live in `src/config`.

- [docs/project-structure.md](docs/project-structure.md): folders, route groups, naming and import rules
- [docs/api-and-state.md](docs/api-and-state.md): the API client, query keys, hooks and where state lives

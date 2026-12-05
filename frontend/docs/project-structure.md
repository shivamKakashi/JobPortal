# Project structure

The code is grouped by feature. Each route file is a thin entry point. Shared UI contains no business logic.

```
src/
  app/                 Routes only: layouts, page.tsx, not-found.tsx, globals.css
  features/<area>/     Everything about one business area
    api.ts             Endpoint functions for the area (calls lib/api)
    types.ts           Request and response types for the area
    queries.ts         TanStack Query keys and hooks
    components/        Screens and the parts they are built from
    lib/               Pure helpers for the area (no React, no fetching)
    hooks/             React hooks that are not queries
  components/
    ui/                Design-system primitives (button, card, dialog, input, table…)
    layout/            App frame: app-shell, sidebar, nav-link, page-header, logo
  config/              routes.ts, navigation.ts, env.ts, site.ts
  lib/
    api/               HTTP client, ApiError, token store, shared API types
    query/             Query client, provider, usePagedQuery
    utils/             cn, date and label formatting
```

Features: `account`, `admin`, `applications`, `auth`, `catalog`, `companies`, `files`, `home`, `jobs`, `notifications`, `student-profile`, `talent`.

## Routes

`app/` holds no logic. A page sets its metadata and renders a single screen:

```tsx
import type { Metadata } from 'next';
import { JobDetailScreen } from '@/features/jobs/components/job-detail-screen';

export const metadata: Metadata = { title: 'Job' };

export default function Page() {
  return <JobDetailScreen />;
}
```

Screens read URL params themselves with `useParams` and `useSearchParams`. A screen that reads search params wraps its content in `<Suspense>`.

| Group | Layout does | URLs |
| --- | --- | --- |
| `(auth)` | `AuthFrame` | `/login`, `/register`, `/register/complete`, `/verify-email`, `/activate`, `/forgot-password`, `/reset-password`, `/company/register`, `/hr/invite`, `/oauth/consent` |
| `(app)` | `RoleGate` (signed in) + `AppShell` with the company switcher, notification bell and user menu | everything below |
| `(app)/(student)` | `RoleGate allow STUDENT` | `/dashboard`, `/jobs`, `/saved`, `/applications`, `/profile` |
| `(app)/(account)` | none (any role) | `/notifications`, `/settings` |
| `(app)/admin` | `RoleGate allow MASTER_ADMIN, PORTAL_HR` | `/admin/**` (the staff and settings screens check for HiLabs Admin) |
| `(app)/company` | `RoleGate allow COMPANY_USER`; `[companyId]` adds `CompanyGate` | `/company`, `/company/[companyId]/**` |

The emailed links and the OAuth consent page are also built by the backend, so their URLs must not change. Every URL is defined in `config/routes.ts`; link through `routes.*` and never type a path string.

## Rules

- Name files in kebab-case and export components by name (`export function JobCard`). Only route files use default exports.
- Name screens `<Thing>Screen`, in `features/<area>/components/<thing>-screen.tsx`.
- `components/ui` and `components/layout` never import from `features/`. The only exception is the app shell, which reads the session and the navigation config.
- A feature may import another feature's `types`, `queries` and display components. It never imports another feature's `api.ts`. Shared transfer logic lives in a `lib/` instead; for example, uploads live in `features/files/lib/transfer.ts`.
- Put each fixed list (stages, labels, field definitions) in the feature's `lib/`, not inside a component.
- Every component that uses hooks or handlers starts with `'use client'`. Route files and layouts stay server components.

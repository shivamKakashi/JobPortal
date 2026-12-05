# API calls and state

## Layers

```
component → queries.ts hook → api.ts function → lib/api/client.ts → backend
```

Components never call `api` or `fetch` directly. They use a hook from a feature's `queries.ts`.

## lib/api

- `apiRequest` / `api.get|post|put|patch|delete` attach the bearer token. They also send `Idempotency-Key` (`idempotencyKey` option) and `If-Match` (`ifMatch` option), refresh once when a 401 comes back, and turn RFC 9457 problems into `ApiError`.
- Every call resolves to an `ApiResult<T>`: `{ data, etag, nextCursor }`.
- Use `errorMessage(err)` for display. Use `isApiError(err, 'SOME_CODE')` to branch on a backend error code.
- The access token lives in memory only (`token-store.ts`). Refreshes are serialised across tabs with a Web Lock and shared over a BroadcastChannel.

## api.ts

One object per feature, for example `jobsApi`, `adminApi`. Each function maps to one endpoint and returns the `ApiResult` promise:

```ts
export const jobsApi = {
  get: (jobId: string) => api.get<JobDetail>(`/jobs/${jobId}`),
  update: (companyId: string, jobId: string, body: JobDraft, etag: string | null) =>
    api.patch<CompanyJob>(`/companies/${companyId}/jobs/${jobId}`, body, { ifMatch: etag }),
};
```

## queries.ts

- **Keys.** Each feature exports a key factory (`jobKeys`, `applicationKeys`, …). Everything that belongs to one company's workspace is keyed under `['companies', companyId, …]`. After a recruiter changes something, `companyKeys.scope(companyId)` refreshes the whole workspace: pipeline counts, job counts and the overview.
- **Reads.** `useQuery` with `enabled: useSignedIn()`, so nothing fetches while signed out. A component reads `q.data?.data`. For a versioned edit it also reads `q.data?.etag`.
- **Lists.** Cursor-paged lists use `usePagedQuery(key, (cursor) => …)`. It returns the infinite query plus a flat `items` array; render `<LoadMore>` from `hasNextPage` and `fetchNextPage`.
- **Writes.** `useMutation` with `onSuccess` invalidating the keys it touched. Return `r.data` from `mutationFn` when the caller needs the result, such as a new id. Components call `mutate` or `mutateAsync` and show a toast. Pending state comes from `isPending`.

## Server state vs UI state

- Data that comes from the server lives in TanStack Query only. Never copy it into `useState`, except as the starting value of a form.
- The session (`me`, sign-in, sign-out, idle warning) comes from `AuthProvider` through `useSession()`.
- The current company comes from the URL (`useCurrentCompanyId()`).
- Everything else is local component state.

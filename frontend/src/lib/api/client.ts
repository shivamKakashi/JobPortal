import { env } from '@/config/env';
import { ApiError } from './errors';
import { refreshSession, tokenStore } from './token-store';
import type { ApiResult, Query } from './types';

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface RequestOptions {
  method?: HttpMethod;
  /** JSON body. */
  body?: unknown;
  query?: Query;
  /**
   * Required on POSTs that create something (PRD §6.4). Feature api.ts functions create one with
   * `newIdempotencyKey()` by default; pass your own to reuse it when the user retries.
   */
  idempotencyKey?: string;
  /** ETag of the version being changed. Required on PATCH / replace-PUT of versioned resources (PRD §6.5). */
  ifMatch?: string | null;
  /** Set false for public endpoints (login, registration links): no bearer token and no refresh-on-401. */
  auth?: boolean;
}

export function newIdempotencyKey(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

export function buildQuery(query?: Query): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) value.forEach((v) => params.append(key, String(v)));
    else params.set(key, String(value));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

/**
 * The single way the app talks to the HiLabs Careers API.
 * Unwraps the `{ data, meta }` envelope, throws `ApiError` for problem+json responses,
 * and refreshes the access token once on a 401.
 */
export async function apiRequest<T = unknown>(path: string, opts: RequestOptions = {}): Promise<ApiResult<T>> {
  const { method = 'GET', body, query, idempotencyKey, ifMatch, auth = true } = opts;

  const send = () => {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
    if (ifMatch) headers['If-Match'] = ifMatch;
    const token = auth ? tokenStore.get() : null;
    if (token) headers.Authorization = `Bearer ${token}`;
    return fetch(`${env.apiBaseUrl}${path}${buildQuery(query)}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'include',
    });
  };

  let res: Response;
  try {
    if (auth && !tokenStore.get()) await refreshSession();
    res = await send();
    if (res.status === 401 && auth) {
      const refreshed = await refreshSession();
      if (refreshed) res = await send();
    }
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the HiLabs Careers server. Check your connection and try again.');
  }

  if (res.status === 204) return { data: undefined as T, etag: res.headers.get('ETag'), nextCursor: null };

  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    /* non-JSON body */
  }

  if (!res.ok) {
    let detail = String(json.detail ?? json.title ?? res.statusText);
    if (res.status === 429) {
      const wait = res.headers.get('Retry-After');
      detail = `Too many attempts. Try again${wait ? ` in ${Math.ceil(Number(wait) / 60)} min` : ' later'}.`;
    }
    throw new ApiError(res.status, String(json.code ?? 'ERROR'), detail, (json.errors as ApiError['errors']) ?? [], json);
  }

  const meta = (json.meta ?? {}) as { nextCursor?: string | null };
  return { data: json.data as T, etag: res.headers.get('ETag'), nextCursor: meta.nextCursor ?? null };
}

type Opts = Omit<RequestOptions, 'method' | 'body'>;

/** Shorthands used by the feature api.ts files. Each returns `{ data, etag, nextCursor }`. */
export const api = {
  get: <T>(path: string, opts: Opts = {}) => apiRequest<T>(path, { ...opts, method: 'GET' }),
  post: <T>(path: string, body?: unknown, opts: Opts = {}) => apiRequest<T>(path, { ...opts, method: 'POST', body: body ?? {} }),
  put: <T>(path: string, body?: unknown, opts: Opts = {}) => apiRequest<T>(path, { ...opts, method: 'PUT', body }),
  patch: <T>(path: string, body: unknown, opts: Opts = {}) => apiRequest<T>(path, { ...opts, method: 'PATCH', body }),
  delete: <T = void>(path: string, opts: Opts = {}) => apiRequest<T>(path, { ...opts, method: 'DELETE' }),
};

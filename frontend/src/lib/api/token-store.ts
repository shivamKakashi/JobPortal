import { env } from '@/config/env';

/**
 * The access token lives only in memory (PRD §6.1); the refresh token is an HttpOnly cookie
 * the browser sends to POST /auth/refresh. Refreshes are rotated, and presenting a rotated
 * token twice revokes the session, so only one refresh may run at a time across all tabs:
 * a Web Lock serialises them and a BroadcastChannel shares the result.
 */

/** The body of any endpoint that signs someone in (login, refresh, activation, registration). */
export interface TokenSession {
  accessToken: string;
  expiresIn: number;
  user: { id: string };
}

type Listener = (session: TokenSession | null) => void;

let current: TokenSession | null = null;
let sharedAt = 0;
let inflight: Promise<TokenSession | null> | null = null;
const listeners = new Set<Listener>();

const channel: BroadcastChannel | null =
  typeof window !== 'undefined' && 'BroadcastChannel' in window ? new BroadcastChannel('hilabs-careers-auth') : null;

channel?.addEventListener('message', (e: MessageEvent<{ type: 'signed-in'; session: TokenSession } | { type: 'signed-out' }>) => {
  if (e.data.type === 'signed-in') {
    sharedAt = Date.now();
    apply(e.data.session);
  } else {
    apply(null);
  }
});

function apply(session: TokenSession | null) {
  current = session;
  listeners.forEach((l) => l(session));
}

export const tokenStore = {
  /** The current access token, or null when signed out. */
  get: (): string | null => current?.accessToken ?? null,

  /** Store a fresh sign-in (login, activation, registration) or clear it, and tell the other tabs. */
  set(session: TokenSession | null) {
    apply(session);
    if (session) sharedAt = Date.now();
    channel?.postMessage(session ? { type: 'signed-in', session } : { type: 'signed-out' });
  },

  /** Called whenever this tab or another one signs in or out. Returns an unsubscribe function. */
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

async function withRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return navigator.locks.request('hilabs-careers-refresh', fn) as Promise<T>;
  }
  return fn();
}

/** Rotates the refresh cookie and returns a new session, or null when signed out. */
export function refreshSession(): Promise<TokenSession | null> {
  if (inflight) return inflight;
  const startedAt = Date.now();
  inflight = withRefreshLock(async () => {
    // Another tab refreshed while we waited for the lock: reuse its token.
    if (current && sharedAt >= startedAt) return current;
    try {
      const res = await fetch(`${env.apiBaseUrl}/auth/refresh`, { method: 'POST', credentials: 'include' });
      if (!res.ok) {
        if (current) tokenStore.set(null);
        return null;
      }
      const body = (await res.json()) as { data: TokenSession };
      tokenStore.set(body.data);
      // Give the broadcast time to reach other tabs before they take the lock.
      await new Promise((r) => setTimeout(r, 120));
      return body.data;
    } catch {
      return null;
    }
  }).finally(() => {
    inflight = null;
  });
  return inflight;
}

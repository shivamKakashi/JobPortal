'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { refreshSession, tokenStore } from '@/lib/api/token-store';
import { authApi } from '../api';
import type { Me, SignedIn } from '../types';

type Status = 'loading' | 'signed-in' | 'signed-out';

interface Session {
  status: Status;
  me: Me | null;
  /** Called with the body of any endpoint that signs the user in. */
  signIn: (session: SignedIn) => Promise<Me>;
  login: (email: string, password: string) => Promise<Me>;
  logout: (everywhere?: boolean) => Promise<void>;
  /** Re-reads GET /auth/me, e.g. after a profile change that moves profileCompletion. */
  reloadMe: () => Promise<void>;
  idleWarning: boolean;
}

const SessionContext = createContext<Session | null>(null);

// PRD §6.1: warn at 15 minutes idle, sign out at 30 (the server rejects the refresh too).
const IDLE_WARN_MS = 15 * 60_000;
const IDLE_LOGOUT_MS = 30 * 60_000;

/**
 * Holds the session for the whole app. On first load it swaps the refresh cookie for an access
 * token (POST /auth/refresh), then reads the user (GET /auth/me). Signing in or out clears the
 * query cache, so no data from one account is ever shown to another.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [me, setMe] = useState<Me | null>(null);
  const [idleWarning, setIdleWarning] = useState(false);
  const queryClient = useQueryClient();
  const lastActivity = useRef(0);

  const loadMe = useCallback(async () => {
    const { data } = await authApi.me();
    setMe(data);
    setStatus('signed-in');
    return data;
  }, []);

  const signIn = useCallback(
    async (session: SignedIn) => {
      queryClient.clear();
      tokenStore.set(session);
      return loadMe();
    },
    [loadMe, queryClient],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const { data } = await authApi.login({ email, password });
      return signIn(data);
    },
    [signIn],
  );

  const logout = useCallback(
    async (everywhere = false) => {
      try {
        await (everywhere ? authApi.logoutEverywhere() : authApi.logout());
      } catch {
        /* already signed out */
      }
      tokenStore.set(null);
      queryClient.clear();
      setMe(null);
      setStatus('signed-out');
    },
    [queryClient],
  );

  // Restore the session from the refresh cookie on first load.
  useEffect(() => {
    let cancelled = false;
    refreshSession()
      .then((s) => (s ? loadMe() : null))
      .catch(() => null)
      .then((m) => {
        if (!cancelled && !m) setStatus('signed-out');
      });
    return () => {
      cancelled = true;
    };
  }, [loadMe]);

  // Follow sign-ins and sign-outs that happen in other tabs or on a failed refresh.
  useEffect(
    () =>
      tokenStore.subscribe((s) => {
        if (!s) {
          setMe(null);
          setStatus('signed-out');
        } else if (s.user.id !== me?.id) {
          queryClient.clear();
          loadMe().catch(() => setStatus('signed-out'));
        }
      }),
    [loadMe, me?.id, queryClient],
  );

  // Idle timer.
  useEffect(() => {
    if (status !== 'signed-in') return;
    lastActivity.current = Date.now();
    const bump = () => {
      lastActivity.current = Date.now();
      setIdleWarning(false);
    };
    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'] as const;
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const timer = window.setInterval(() => {
      const idle = Date.now() - lastActivity.current;
      if (idle >= IDLE_LOGOUT_MS) void logout();
      else setIdleWarning(idle >= IDLE_WARN_MS);
    }, 30_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, bump));
      window.clearInterval(timer);
    };
  }, [status, logout]);

  const reloadMe = useCallback(async () => {
    await loadMe();
  }, [loadMe]);

  const value = useMemo(
    () => ({ status, me, signIn, login, logout, reloadMe, idleWarning }),
    [status, me, signIn, login, logout, reloadMe, idleWarning],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

/** The current session: status, user, sign-in and sign-out. */
export function useSession(): Session {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside AuthProvider');
  return ctx;
}

/** For query hooks: wait for the session before calling a signed-in endpoint. */
export function useSignedIn(): boolean {
  return useSession().status === 'signed-in';
}

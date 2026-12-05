import { AsyncLocalStorage } from 'node:async_hooks';

export type PlatformRole = 'MASTER_ADMIN' | 'PORTAL_HR' | 'COMPANY_USER' | 'STUDENT';

export interface Actor {
  userId: string;
  role: PlatformRole;
  sessionId: string;
  email: string;
  /** Set when the request signed in with a personal access token (MCP) instead of a session. */
  apiToken?: { id: string; allowWrites: boolean };
}

export interface RequestContext {
  requestId: string;
  ip: string;
  userAgent: string;
  actor?: Actor;
}

const storage = new AsyncLocalStorage<RequestContext>();

export const requestContext = {
  run<T>(ctx: RequestContext, fn: () => T): T {
    return storage.run(ctx, fn);
  },
  get(): RequestContext | undefined {
    return storage.getStore();
  },
  setActor(actor: Actor): void {
    const store = storage.getStore();
    if (store) store.actor = actor;
  },
};

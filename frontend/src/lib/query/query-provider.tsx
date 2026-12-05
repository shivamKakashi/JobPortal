'use client';

import { useState, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { makeQueryClient } from './query-client';

/** Gives every client component access to the shared server-data cache. */
export function QueryProvider({ children }: { children: ReactNode }) {
  // One client per browser tab, created on first render and kept for the tab's lifetime.
  const [client] = useState(makeQueryClient);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

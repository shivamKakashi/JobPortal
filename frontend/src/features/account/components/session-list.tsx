'use client';

import { Laptop, LogOut } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { PageLoader } from '@/components/ui/spinner';
import { useToast } from '@/components/ui/toast';
import { useSession } from '@/features/auth/components/auth-provider';
import { formatDateTime, timeAgo } from '@/lib/utils/format';
import { useEndSession, useSessions } from '../queries';

/** Where the user is signed in, with per-device and everywhere sign-out. */
export function SessionList() {
  const q = useSessions();
  const endSession = useEndSession();
  const { logout } = useSession();
  const toast = useToast();
  return (
    <Card>
      <CardHeader
        title="Where you are signed in"
        actions={
          <Button variant="outline" size="sm" onClick={() => logout(true)}>
            <LogOut className="size-4" /> Sign out everywhere
          </Button>
        }
      />
      {q.isLoading ? (
        <PageLoader />
      ) : (
        <ul className="divide-y divide-line">
          {q.data?.data.map((s) => (
            <li key={s.sessionId} className="flex items-center gap-3 px-5 py-3.5">
              <Laptop className="size-5 shrink-0 text-muted" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 truncate text-sm font-medium">
                  <span className="truncate">{s.device ?? 'Unknown device'}</span>
                  {s.current && <Badge tone="blue">This device</Badge>}
                </div>
                <div className="text-xs text-muted">
                  IP {s.ip ?? '—'} · signed in {formatDateTime(s.createdAt)} · active {timeAgo(s.lastUsedAt ?? s.createdAt)}
                </div>
              </div>
              {!s.current && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-danger"
                  onClick={() => endSession.mutate(s.sessionId, { onSuccess: () => toast('Session signed out') })}
                >
                  Sign out
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}


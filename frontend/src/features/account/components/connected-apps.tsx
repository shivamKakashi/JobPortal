'use client';

import { Bot } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { formatDate, timeAgo } from '@/lib/utils/format';
import { useConnectedApps, useDisconnectApp } from '../queries';

/** AI apps connected through OAuth sign-in (Claude, ChatGPT…). Hidden when there are none. */
export function ConnectedApps() {
  const q = useConnectedApps();
  const disconnect = useDisconnectApp();
  const toast = useToast();
  const apps = q.data?.data ?? [];
  if (!apps.length) return null;
  return (
    <div className="border-b border-line">
      <div className="px-5 pt-4 text-sm font-medium">Connected apps</div>
      <ul className="divide-y divide-line">
        {apps.map((a) => (
          <li key={a.grantId} className="flex items-center gap-3 px-5 py-3.5">
            <Bot className="size-5 shrink-0 text-muted" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                <span className="truncate">{a.appName}</span>
                <Badge tone={a.allowWrites ? 'amber' : 'neutral'}>{a.allowWrites ? 'Can make changes' : 'Read only'}</Badge>
              </div>
              <div className="text-xs text-muted">
                connected {formatDate(a.createdAt)} · {a.lastUsedAt ? `used ${timeAgo(a.lastUsedAt)}` : 'never used'}
              </div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="text-danger"
              onClick={() => disconnect.mutate(a.grantId, { onSuccess: () => toast(`${a.appName} disconnected`) })}
            >
              Disconnect
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

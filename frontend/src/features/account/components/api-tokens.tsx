'use client';

import { useState, type FormEvent } from 'react';
import { KeyRound, Plus } from 'lucide-react';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/choice';
import { Field, Input, Select } from '@/components/ui/input';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { useToast } from '@/components/ui/toast';
import { env } from '@/config/env';
import { formatDate, timeAgo } from '@/lib/utils/format';
import { useApiTokens, useCreateApiToken, useRevokeApiToken } from '../queries';
import { ConnectedApps } from './connected-apps';
import { CopyButton } from './copy-button';

const MCP_URL = `${env.apiBaseUrl}/mcp`;

/**
 * Personal access tokens for AI tools that connect over MCP. Hidden while the mcp_access
 * feature is switched off (the API answers 404).
 */
export function ApiTokens() {
  const q = useApiTokens();
  const createToken = useCreateApiToken();
  const revokeToken = useRevokeApiToken();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [days, setDays] = useState('90');
  const [allowWrites, setAllowWrites] = useState(false);
  const [created, setCreated] = useState<{ name: string; token: string } | null>(null);

  if (q.isError) return null;
  const tokens = q.data?.data ?? [];

  function create(e: FormEvent) {
    e.preventDefault();
    createToken.mutate(
      { name: name.trim(), allowWrites, expiresInDays: Number(days) },
      {
        onSuccess: (data) => {
          setCreated({ name: data.name, token: data.token });
          setAdding(false);
          setName('');
          setAllowWrites(false);
        },
      },
    );
  }

  return (
    <Card>
      <CardHeader
        title="AI assistants (MCP)"
        description="Connect Claude, Codex, Antigravity or another AI tool to your account. It can do only what you can do here."
        actions={
          !adding && (
            <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
              <Plus className="size-4" /> New token
            </Button>
          )
        }
      />

      <div className="space-y-2 border-b border-line px-5 py-4 text-sm">
        <div className="font-medium">Server address</div>
        <div className="flex flex-wrap items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-sm bg-paper px-2 py-1.5 text-xs">{MCP_URL}</code>
          <CopyButton text={MCP_URL} label="Copy" />
        </div>
        <p className="text-xs text-muted">
          Claude and ChatGPT: add this address as a custom connector and sign in when asked; no token needed. Other tools: add it as a remote MCP
          server with the header <code>Authorization: Bearer &lt;your token&gt;</code>.
        </p>
      </div>

      <ConnectedApps />

      {created && (
        <Alert tone="success" title={`Token “${created.name}” created`} className="m-5">
          <p>Copy it now. It is shown only this once.</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded-sm bg-white px-2 py-1.5 text-xs text-ink">{created.token}</code>
            <CopyButton text={created.token} label="Copy token" />
          </div>
          <button type="button" onClick={() => setCreated(null)} className="mt-2 text-xs font-medium text-muted hover:text-ink">
            I have copied it
          </button>
        </Alert>
      )}

      {adding && (
        <form className="space-y-4 border-b border-line p-5" onSubmit={create}>
          <ErrorAlert error={createToken.error} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" required hint="Where you will use it, e.g. “Claude Code on my laptop”">
              <Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
            </Field>
            <Field label="Expires after">
              <Select value={days} onChange={(e) => setDays(e.target.value)}>
                <option value="30">30 days</option>
                <option value="90">90 days</option>
                <option value="365">1 year</option>
              </Select>
            </Field>
          </div>
          <Checkbox
            checked={allowWrites}
            onChange={(e) => setAllowWrites(e.target.checked)}
            label="Allow changes"
            description="Off: the AI tool can only read. On: it can also act for you, such as applying to a job or moving an applicant."
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createToken.isPending}>
              Create token
            </Button>
          </div>
        </form>
      )}

      {q.isLoading ? (
        <PageLoader />
      ) : tokens.length === 0 ? (
        <EmptyState icon={<KeyRound className="size-5" />} title="No tokens yet">
          Create a token to connect an AI tool.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line">
          {tokens.map((t) => (
            <li key={t.tokenId} className="flex items-center gap-3 px-5 py-3.5">
              <KeyRound className="size-5 shrink-0 text-muted" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  <span className="truncate">{t.name}</span>
                  <Badge tone={t.allowWrites ? 'amber' : 'neutral'}>{t.allowWrites ? 'Can make changes' : 'Read only'}</Badge>
                </div>
                <div className="text-xs text-muted">
                  {t.tokenPrefix}… · {t.lastUsedAt ? `used ${timeAgo(t.lastUsedAt)}` : 'never used'} · expires {formatDate(t.expiresAt)}
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="text-danger"
                onClick={() => revokeToken.mutate(t.tokenId, { onSuccess: () => toast('Token revoked') })}
              >
                Revoke
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}


'use client';

import { useState } from 'react';
import { Globe, Trash2 } from 'lucide-react';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { useAddDomain, useDomains, useRemoveDomain } from '../queries';

/** The company's email domains. Admins add and remove them; HiLabs verifies them. */
export function DomainList({ companyId, isAdmin }: { companyId: string; isAdmin: boolean }) {
  const q = useDomains(companyId);
  const addDomain = useAddDomain(companyId);
  const removeDomain = useRemoveDomain(companyId);
  const [domain, setDomain] = useState('');
  const [error, setError] = useState<unknown>(null);
  const toast = useToast();

  const act = async (fn: () => Promise<unknown>, msg: string) => {
    setError(null);
    try {
      await fn();
      toast(msg);
    } catch (err) {
      setError(err);
    }
  };

  return (
    <Card>
      <CardHeader title="Email domains" description="HiLabs verifies each domain. Recruiters on a verified domain get a Company domain badge." />
      <div className="space-y-3 p-5">
        <ErrorAlert error={error} />
        {q.data?.data.length === 0 && <p className="text-sm text-muted">No domains yet.</p>}
        <ul className="space-y-2">
          {q.data?.data.map((d) => (
            <li key={d.domainId} className="flex items-center gap-2 text-sm">
              <Globe className="size-4 text-muted" />
              <span className="flex-1 font-medium">{d.domain}</span>
              <Badge tone={d.verified ? 'blue' : 'amber'}>{d.verified ? 'Verified' : 'Pending'}</Badge>
              {isAdmin && (
                <button className="p-1 text-muted hover:text-danger" aria-label={`Remove ${d.domain}`} onClick={() => act(() => removeDomain.mutateAsync(d.domainId), 'Domain removed')}>
                  <Trash2 className="size-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
        {isAdmin && (
          <form
            className="flex gap-2 pt-2"
            onSubmit={(e) => {
              e.preventDefault();
              void act(async () => {
                await addDomain.mutateAsync(domain.trim().toLowerCase());
                setDomain('');
              }, 'Domain added. HiLabs will verify it.');
            }}
          >
            <Input
              value={domain}
              onChange={(e) => {
                setDomain(e.target.value);
                setError(null);
              }}
              placeholder="northstar.com"
              required
              minLength={3}
            />
            <Button type="submit" variant="dark">
              Add
            </Button>
          </form>
        )}
        {isAdmin && <Alert tone="info">Free-mail domains such as gmail.com cannot be added.</Alert>}
      </div>
    </Card>
  );
}

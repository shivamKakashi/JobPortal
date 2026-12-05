'use client';

import { Check, X } from 'lucide-react';
import { ErrorAlert } from '@/components/ui/alert';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';
import { label, timeAgo } from '@/lib/utils/format';
import { useDecideMembership, useMembershipRequests } from '../queries';
import type { MembershipRequest } from '../types';

/** Recruiters waiting for a company admin's approval. Hidden when there are none. */
export function MembershipRequestList({ companyId }: { companyId: string }) {
  const q = useMembershipRequests(companyId);
  const decision = useDecideMembership(companyId);
  const toast = useToast();
  const items = q.data?.data ?? [];
  if (!items.length) return null;

  const decide = (r: MembershipRequest, d: 'APPROVED' | 'REJECTED') =>
    decision.mutate(
      { requestId: r.requestId, decision: d },
      { onSuccess: () => toast(d === 'APPROVED' ? `${r.name} can now recruit` : `${r.name}'s request declined`) },
    );

  return (
    <Card accent>
      <CardHeader title={`Waiting for approval (${items.length})`} description="These recruiters accepted an invitation that needs your approval." />
      <ErrorAlert error={decision.error} className="m-5" />
      <ul className="divide-y divide-line">
        {items.map((r) => (
          <li key={r.requestId} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
            <Avatar name={r.name} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">
                {r.name} <span className="text-muted">· {r.designation ?? label(r.membershipRole)}</span>
              </div>
              <div className="text-xs text-muted">
                {r.email} · requested {timeAgo(r.requestedAt)}
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={() => decide(r, 'REJECTED')}>
              <X className="size-4" /> Decline
            </Button>
            <Button size="sm" onClick={() => decide(r, 'APPROVED')}>
              <Check className="size-4" /> Approve
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}


'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Mail, Plus } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { ErrorAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table } from '@/components/ui/data-table';
import { LoadMore } from '@/components/ui/load-more';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { Tabs } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { routes } from '@/config/routes';
import { formatDate, label } from '@/lib/utils/format';
import { useCompanyInvitationAction, useCompanyInvitationPages } from '../queries';
import type { CompanyInvitation } from '../types';
import { InviteCompanyDialog } from './invite-company-dialog';

const TONE = { PENDING: 'amber', ACCEPTED: 'green', REVOKED: 'neutral', EXPIRED: 'neutral' } as const;

/** Route A (PRD §3.2): a private link the company uses to register itself. */
export function CompanyInvitationsScreen() {
  const [status, setStatus] = useState<'ALL' | CompanyInvitation['status']>('ALL');
  const [open, setOpen] = useState(false);
  const list = useCompanyInvitationPages({ status: status === 'ALL' ? undefined : status, limit: 25 });
  const action = useCompanyInvitationAction();
  const toast = useToast();

  return (
    <>
      <PageHeader
        eyebrow="Route A"
        title="Company invitations"
        description="Send a private link. The company fills in its details and its admin account, then waits for your approval (unless pre-approved)."
        actions={
          <Button onClick={() => setOpen(true)}>
            <Plus className="size-4" /> Invite a company
          </Button>
        }
      />
      <Tabs
        tabs={[
          { value: 'ALL', label: 'All' },
          { value: 'PENDING', label: 'Pending' },
          { value: 'ACCEPTED', label: 'Accepted' },
          { value: 'EXPIRED', label: 'Expired' },
          { value: 'REVOKED', label: 'Revoked' },
        ]}
        value={status}
        onChange={setStatus}
      />
      <ErrorAlert error={action.error ?? list.error} className="mb-4" />
      <Card>
        {list.isLoading ? (
          <PageLoader />
        ) : list.items.length === 0 ? (
          <EmptyState icon={<Mail className="size-5" />} title="No invitations" action={<Button size="sm" onClick={() => setOpen(true)}>Invite a company</Button>} />
        ) : (
          <Table head={['Company', 'Contact', 'Status', 'Expires', '']}>
            {list.items.map((i) => (
              <tr key={i.invitationId}>
                <td className="px-4 py-3">
                  {i.companyId ? (
                    <Link href={routes.admin.company(i.companyId)} className="font-medium hover:text-brand">
                      {i.proposedCompanyName}
                    </Link>
                  ) : (
                    <span className="font-medium">{i.proposedCompanyName}</span>
                  )}
                  <div className="text-xs text-muted">
                    Sent {formatDate(i.createdAt)}
                    {i.preApproved && ' · pre-approved'}
                    {i.note && ` · ${i.note}`}
                  </div>
                </td>
                <td className="px-4 py-3 text-[13px]">{i.contactEmail}</td>
                <td className="px-4 py-3">
                  <Badge tone={TONE[i.status]}>{label(i.status)}</Badge>
                </td>
                <td className="px-4 py-3 text-muted">{formatDate(i.expiresAt)}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  {i.status === 'PENDING' && (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => action.mutate({ invitationId: i.invitationId, action: 'extend' }, { onSuccess: () => toast('Invitation extended') })}>
                        Extend
                      </Button>
                      <Button size="sm" variant="ghost" className="text-danger" onClick={() => action.mutate({ invitationId: i.invitationId, action: 'revoke' }, { onSuccess: () => toast('Invitation revoked') })}>
                        Revoke
                      </Button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <LoadMore hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()} />
      {open && <InviteCompanyDialog onClose={() => setOpen(false)} />}
    </>
  );
}

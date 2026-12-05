'use client';

import { MailPlus, RotateCw } from 'lucide-react';
import { ErrorAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Table } from '@/components/ui/data-table';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { useToast } from '@/components/ui/toast';
import { formatDate, label } from '@/lib/utils/format';
import { useHrInvitations, useInvitationAction } from '../queries';

/** Invitations the company has sent, with resend and revoke for pending ones. */
export function HrInvitationList({ companyId }: { companyId: string }) {
  const q = useHrInvitations(companyId);
  const action = useInvitationAction(companyId);
  const toast = useToast();
  const items = q.data?.data ?? [];

  return (
    <Card>
      <CardHeader title="Invitations" description="Links are single-use and expire after the HR invite period (7 days by default)." />
      <ErrorAlert error={action.error} className="m-5" />
      {q.isLoading ? (
        <PageLoader />
      ) : items.length === 0 ? (
        <EmptyState icon={<MailPlus className="size-5" />} title="No invitations sent" />
      ) : (
        <Table head={['Email', 'Role', 'Approval', 'Status', 'Expires', '']}>
          {items.map((i) => (
            <tr key={i.invitationId}>
              <td className="px-4 py-3 font-medium">{i.invitedEmail}</td>
              <td className="px-4 py-3">{label(i.membershipRole)}</td>
              <td className="px-4 py-3 text-muted">{i.preApproved ? 'Pre-approved' : 'Needs approval'}</td>
              <td className="px-4 py-3">
                <Badge tone={i.status === 'PENDING' ? 'amber' : i.status === 'ACCEPTED' ? 'green' : 'neutral'}>{label(i.status)}</Badge>
              </td>
              <td className="px-4 py-3 text-muted">{formatDate(i.expiresAt)}</td>
              <td className="px-4 py-3 text-right whitespace-nowrap">
                {i.status === 'PENDING' && (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => action.mutate({ invitationId: i.invitationId, action: 'resend' }, { onSuccess: () => toast('New link sent') })}>
                      <RotateCw className="size-3.5" /> Resend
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
  );
}


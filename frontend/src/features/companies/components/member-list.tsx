'use client';

import { useState } from 'react';
import { UserMinus } from 'lucide-react';
import { ErrorAlert } from '@/components/ui/alert';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Table } from '@/components/ui/data-table';
import { Modal } from '@/components/ui/dialog';
import { Select } from '@/components/ui/input';
import { PageLoader } from '@/components/ui/spinner';
import { useToast } from '@/components/ui/toast';
import { useSession } from '@/features/auth/components/auth-provider';
import { formatDate, label } from '@/lib/utils/format';
import { useChangeMemberRole, useDeactivateMember, useMembers } from '../queries';
import type { Member, MembershipRole } from '../types';

/** The company's recruiters. Admins can change roles and remove people. */
export function MemberList({ companyId, isAdmin }: { companyId: string; isAdmin: boolean }) {
  const q = useMembers(companyId);
  const changeRoleMutation = useChangeMemberRole(companyId);
  const deactivate = useDeactivateMember(companyId);
  const { me } = useSession();
  const toast = useToast();
  const [removing, setRemoving] = useState<Member | null>(null);

  const changeRole = (m: Member, role: MembershipRole) =>
    changeRoleMutation.mutate({ userId: m.userId, role }, { onSuccess: () => toast(`${m.name} is now ${label(role)}`) });

  return (
    <Card>
      <CardHeader title="Members" />
      <ErrorAlert error={changeRoleMutation.error ?? deactivate.error} className="m-5" />
      {q.isLoading ? (
        <PageLoader />
      ) : (
        <Table head={['Name', 'Role', 'Email', 'Status', 'Joined', '']}>
          {q.data?.data.map((m) => (
            <tr key={m.userId}>
              <td className="px-4 py-3">
                <div className="flex items-center gap-3">
                  <Avatar name={m.name} size="sm" />
                  <div>
                    <div className="font-medium">
                      {m.name} {m.userId === me?.id && <span className="text-xs text-muted">(you)</span>}
                    </div>
                    <div className="text-xs text-muted">{m.designation ?? '—'}</div>
                  </div>
                </div>
              </td>
              <td className="px-4 py-3">
                {isAdmin && m.status === 'ACTIVE' ? (
                  <Select value={m.role} onChange={(e) => changeRole(m, e.target.value as MembershipRole)} className="h-8 w-40 text-xs">
                    <option value="COMPANY_ADMIN">Company admin</option>
                    <option value="COMPANY_HR">Company HR</option>
                  </Select>
                ) : (
                  <Badge tone={m.role === 'COMPANY_ADMIN' ? 'dark' : 'neutral'}>{label(m.role)}</Badge>
                )}
              </td>
              <td className="px-4 py-3">
                <div className="text-[13px]">{m.email}</div>
                {m.emailDomainStatus && (
                  <Badge tone={m.emailDomainStatus === 'COMPANY_DOMAIN' ? 'blue' : 'neutral'} className="mt-1">
                    {m.emailDomainStatus === 'COMPANY_DOMAIN' ? 'Company domain' : 'Personal email'}
                  </Badge>
                )}
              </td>
              <td className="px-4 py-3">
                <Badge tone={m.status === 'ACTIVE' ? 'green' : 'neutral'}>{label(m.status)}</Badge>
              </td>
              <td className="px-4 py-3 text-muted">{formatDate(m.joinedAt)}</td>
              <td className="px-4 py-3 text-right">
                {isAdmin && m.status === 'ACTIVE' && (
                  <Button size="sm" variant="ghost" className="text-danger" onClick={() => setRemoving(m)}>
                    <UserMinus className="size-4" /> Remove
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
      <Modal
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={`Remove ${removing?.name}?`}
        description="They lose access to this company immediately. The last active admin cannot be removed."
        footer={
          <>
            <Button variant="outline" onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                const m = removing!;
                setRemoving(null);
                deactivate.mutate(m.userId, { onSuccess: () => toast(`${m.name} removed`) });
              }}
            >
              Remove
            </Button>
          </>
        }
      />
    </Card>
  );
}


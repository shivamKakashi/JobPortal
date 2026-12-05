'use client';

import { useState } from 'react';
import { ShieldCheck, UserPlus } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table } from '@/components/ui/data-table';
import { Modal } from '@/components/ui/dialog';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { useToast } from '@/components/ui/toast';
import { useSession } from '@/features/auth/components/auth-provider';
import { formatDate, label, timeAgo } from '@/lib/utils/format';
import { useStaff, useStaffAction } from '../queries';
import type { Staff } from '../types';
import { AddStaffDialog } from './add-staff-dialog';

/** /admin/staff: HiLabs Admin and HR accounts (HiLabs Admin only). */
export function StaffScreen() {
  const { me } = useSession();
  const q = useStaff(me?.role === 'MASTER_ADMIN');
  const staffAction = useStaffAction();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<Staff | null>(null);
  const toast = useToast();

  if (me?.role !== 'MASTER_ADMIN') return <Alert tone="warning">Only the HiLabs Admin manages staff.</Alert>;

  return (
    <>
      <PageHeader
        eyebrow="HiLabs Admin"
        title="HiLabs staff"
        description="HiLabs HR run day-to-day operations: allowlists, companies and reviews. Deactivating someone signs them out everywhere."
        actions={
          <Button onClick={() => setOpen(true)}>
            <UserPlus className="size-4" /> Add HiLabs HR
          </Button>
        }
      />
      <ErrorAlert error={staffAction.error ?? q.error} className="mb-4" />
      <Card>
        {q.isLoading ? (
          <PageLoader />
        ) : !q.data?.data.length ? (
          <EmptyState icon={<ShieldCheck className="size-5" />} title="No staff yet" />
        ) : (
          <Table head={['Name', 'Role', 'Status', 'Companies', 'Last sign-in', '']}>
            {q.data.data.map((s) => (
              <tr key={s.userId}>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <Avatar name={s.name} size="sm" />
                    <div>
                      <div className="font-medium">
                        {s.name} {s.userId === me.id && <span className="text-xs text-muted">(you)</span>}
                      </div>
                      <div className="text-xs text-muted">{s.email}</div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <Badge tone={s.role === 'MASTER_ADMIN' ? 'dark' : 'blue'}>{s.role === 'MASTER_ADMIN' ? 'HiLabs Admin' : 'HiLabs HR'}</Badge>
                </td>
                <td className="px-4 py-3">
                  <Badge tone={s.status === 'ACTIVE' ? 'green' : s.status === 'PENDING_ACTIVATION' ? 'amber' : 'neutral'}>{label(s.status)}</Badge>
                </td>
                <td className="px-4 py-3 tabular-nums">{s.assignedCompanies}</td>
                <td className="px-4 py-3 text-muted">{s.lastLoginAt ? timeAgo(s.lastLoginAt) : `Added ${formatDate(s.createdAt)}`}</td>
                <td className="px-4 py-3 text-right">
                  {s.userId !== me.id &&
                    (s.status === 'DEACTIVATED' ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => staffAction.mutate({ userId: s.userId, action: 'reactivate' }, { onSuccess: () => toast(`${s.name} reactivated`) })}
                      >
                        Reactivate
                      </Button>
                    ) : (
                      <Button size="sm" variant="ghost" className="text-danger" onClick={() => setConfirm(s)}>
                        Deactivate
                      </Button>
                    ))}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title={`Deactivate ${confirm?.name}?`}
        description="All their sessions end now. Companies assigned to them need a new HiLabs HR."
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                const s = confirm!;
                setConfirm(null);
                staffAction.mutate(
                  { userId: s.userId, action: 'deactivate' },
                  { onSuccess: (n) => toast(n ? `${s.name} deactivated. ${n} companies need reassigning.` : `${s.name} deactivated`) },
                );
              }}
            >
              Deactivate
            </Button>
          </>
        }
      >
        {confirm && confirm.assignedCompanies > 0 && <Alert tone="warning">{confirm.assignedCompanies} companies are assigned to them. Reassign them from each company page.</Alert>}
      </Modal>
      {open && <AddStaffDialog onClose={() => setOpen(false)} />}
    </>
  );
}

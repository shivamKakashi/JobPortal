'use client';

import { useState } from 'react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { label } from '@/lib/utils/format';
import { useAssignCompany, useStaff } from '../queries';
import type { AdminCompany } from '../types';

/** Which HiLabs HR looks after the company (HiLabs Admin only). */
export function CompanyAssignmentCard({ company }: { company: AdminCompany }) {
  const staff = useStaff();
  const assign = useAssignCompany(company.companyId);
  const [hr, setHr] = useState(company.assignedPortalHrId ?? '');
  const [reason, setReason] = useState('');
  const toast = useToast();
  const current = staff.data?.data.find((s) => s.userId === company.assignedPortalHrId);
  return (
    <Card>
      <CardHeader title="Assigned HiLabs HR" description={current ? `${current.name} (${current.email})` : 'Not assigned'} />
      <div className="space-y-3 p-5">
        <ErrorAlert error={assign.error} />
        <Select value={hr} onChange={(e) => setHr(e.target.value)}>
          <option value="">Select HiLabs staff…</option>
          {staff.data?.data
            .filter((s) => s.status === 'ACTIVE')
            .map((s) => (
              <option key={s.userId} value={s.userId}>
                {s.name} · {label(s.role)}
              </option>
            ))}
        </Select>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (min 5 characters)" />
        <Button
          variant="dark"
          className="w-full"
          loading={assign.isPending}
          disabled={!hr || hr === company.assignedPortalHrId || reason.trim().length < 5}
          onClick={() =>
            assign.mutate(
              { portalHrUserId: hr, reason: reason.trim() },
              {
                onSuccess: () => {
                  setReason('');
                  toast('Assignment changed');
                },
              },
            )
          }
        >
          Reassign
        </Button>
      </div>
    </Card>
  );
}

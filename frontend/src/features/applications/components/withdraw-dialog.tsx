'use client';

import { useState } from 'react';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Field, Select, Textarea } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { WITHDRAWAL_REASONS } from '../lib/stages';
import { useWithdraw } from '../queries';
import type { StudentApplication, WithdrawalReason } from '../types';

export function WithdrawDialog({ open, onClose, application }: { open: boolean; onClose: () => void; application: StudentApplication }) {
  const [reason, setReason] = useState<WithdrawalReason>(application.stage === 'OFFERED' ? 'OFFER_DECLINED' : 'NOT_INTERESTED');
  const [note, setNote] = useState('');
  const withdraw = useWithdraw(application.id);
  const toast = useToast();

  function submit() {
    withdraw.mutate(
      { reason, ...(note.trim() ? { note: note.trim() } : {}) },
      {
        onSuccess: () => {
          toast('Application withdrawn');
          onClose();
        },
      },
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Withdraw application?"
      description={application.job.title}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Keep application
          </Button>
          <Button variant="danger" onClick={submit} loading={withdraw.isPending}>
            Withdraw
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <ErrorAlert error={withdraw.error} />
        <Alert tone="warning">You can apply to this job again only after the cooldown (90 days by default), and only if it is still open.</Alert>
        <Field label="Reason">
          <Select value={reason} onChange={(e) => setReason(e.target.value as WithdrawalReason)}>
            {WITHDRAWAL_REASONS.filter((r) => application.stage === 'OFFERED' || r.value !== 'OFFER_DECLINED').map((r) => (
              <option key={r.value} value={r.value}>
                {r.text}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Note to the company" hint="Optional">
          <Textarea rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

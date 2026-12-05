'use client';

import { useState } from 'react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/choice';
import { Modal } from '@/components/ui/dialog';
import { Field, Textarea } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { useCompanyDecision } from '../queries';
import type { AdminCompany } from '../types';

export type DecisionKind = 'approve' | 'reject' | 'suspend' | 'reactivate';

/** Approve, reject, suspend or reactivate a company, with the checks done and a reason. */
export function CompanyDecisionDialog({ kind, company, onClose }: { kind: DecisionKind; company: AdminCompany; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [checks, setChecks] = useState(company.verificationChecklist ?? { websiteChecked: false, linkedinChecked: false, gstinChecked: false });
  const decide = useCompanyDecision(company.companyId);
  const toast = useToast();
  const needsReason = kind !== 'approve';
  const text = {
    approve: { title: `Approve ${company.name}?`, desc: 'The company becomes active and can publish jobs, search talent and invite recruiters.', btn: 'Approve', done: 'approved' },
    reject: { title: `Reject ${company.name}?`, desc: 'The company admin is told it was not approved.', btn: 'Reject', done: 'rejected' },
    suspend: { title: `Suspend ${company.name}?`, desc: 'Its jobs are hidden from students and every member is signed out.', btn: 'Suspend', done: 'suspended' },
    reactivate: { title: `Reactivate ${company.name}?`, desc: 'Jobs become visible again and members can sign in.', btn: 'Reactivate', done: 'reactivated' },
  }[kind];

  return (
    <Modal
      open
      onClose={onClose}
      title={text.title}
      description={text.desc}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={kind === 'approve' || kind === 'reactivate' ? 'primary' : 'danger'}
            loading={decide.isPending}
            disabled={needsReason && reason.trim().length < 10}
            onClick={() =>
              decide.mutate(
                kind === 'approve' || kind === 'reject'
                  ? { kind, verificationChecklist: checks, ...(reason.trim() ? { reason: reason.trim() } : {}) }
                  : { kind, reason: reason.trim() },
                {
                  onSuccess: () => {
                    toast(`${company.name} ${text.done}`);
                    onClose();
                  },
                },
              )
            }
          >
            {text.btn}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <ErrorAlert error={decide.error} />
        {(kind === 'approve' || kind === 'reject') && (
          <div className="space-y-2">
            <div className="text-[13px] font-medium">Checks done</div>
            <Checkbox label="Website" checked={checks.websiteChecked} onChange={(e) => setChecks({ ...checks, websiteChecked: e.target.checked })} />
            <Checkbox label="LinkedIn page" checked={checks.linkedinChecked} onChange={(e) => setChecks({ ...checks, linkedinChecked: e.target.checked })} />
            <Checkbox label="GSTIN" checked={checks.gstinChecked} onChange={(e) => setChecks({ ...checks, gstinChecked: e.target.checked })} />
          </div>
        )}
        <Field label={needsReason ? 'Reason' : 'Reason (optional)'} required={needsReason} hint={needsReason ? 'At least 10 characters. Recorded in the audit log.' : undefined}>
          <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} />
        </Field>
      </div>
    </Modal>
  );
}

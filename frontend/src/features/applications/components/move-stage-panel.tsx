'use client';

import { useState } from 'react';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/choice';
import { Field, Select, Textarea } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { label } from '@/lib/utils/format';
import { REJECT_REASONS, nextStages } from '../lib/stages';
import { useMoveStage } from '../queries';
import type { RecruiterApplication, RejectionReason, Stage } from '../types';

/** Moves one applicant forward (or rejects them). Uses the application's ETag. */
export function MoveStagePanel({ companyId, application, etag }: { companyId: string; application: RecruiterApplication; etag: string | null }) {
  const options = nextStages(application.stage);
  const [toStage, setToStage] = useState<Stage | ''>(options[0] ?? '');
  const [reasonCode, setReasonCode] = useState<RejectionReason>('SKILLS_MISMATCH');
  const [message, setMessage] = useState('');
  const [notify, setNotify] = useState(true);
  const move = useMoveStage(companyId, application.id);
  const toast = useToast();

  if (!options.length) {
    return (
      <Alert tone="info" title={`This application is ${label(application.stage).toLowerCase()}`}>
        {application.stage === 'WITHDRAWN' && application.withdrawalReason
          ? `The student withdrew: ${label(application.withdrawalReason)}.`
          : 'It is closed and cannot move again.'}
      </Alert>
    );
  }

  function submit() {
    if (!toStage) return;
    move.mutate(
      {
        move: {
          toStage,
          ...(toStage === 'REJECTED' ? { reasonCode } : {}),
          ...(message.trim() ? { messageToCandidate: message.trim() } : {}),
          notify,
        },
        etag,
      },
      {
        onSuccess: () => {
          setMessage('');
          toast(`Moved to ${label(toStage)}`);
        },
      },
    );
  }

  return (
    <Card accent className="p-5">
      <div className="mb-3 text-xs font-semibold tracking-wide text-muted uppercase">Move stage</div>
      <div className="space-y-3">
        <ErrorAlert error={move.error} />
        <Select value={toStage} onChange={(e) => setToStage(e.target.value as Stage)}>
          {options.map((s) => (
            <option key={s} value={s}>
              {s === 'REJECTED' ? 'Reject' : label(s)}
            </option>
          ))}
        </Select>
        {toStage === 'REJECTED' && (
          <Field label="Reason (never shown to the student)">
            <Select value={reasonCode} onChange={(e) => setReasonCode(e.target.value as RejectionReason)}>
              {REJECT_REASONS.map((r) => (
                <option key={r} value={r}>
                  {label(r)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Message to the candidate (optional, they will see it)" maxLength={2000} />
        <Checkbox label="Notify the candidate" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
        <Button className="w-full" variant={toStage === 'REJECTED' ? 'danger' : 'primary'} loading={move.isPending} onClick={submit}>
          {toStage === 'REJECTED' ? 'Reject applicant' : `Move to ${label(toStage || '')}`}
        </Button>
        <p className="text-xs text-muted">Stages only move forward. You can skip steps.</p>
      </div>
    </Card>
  );
}

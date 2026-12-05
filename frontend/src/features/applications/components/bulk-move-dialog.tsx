'use client';

import { useState } from 'react';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/choice';
import { Modal } from '@/components/ui/dialog';
import { Field, Select, Textarea } from '@/components/ui/input';
import { label } from '@/lib/utils/format';
import { REJECT_REASONS, nextStages } from '../lib/stages';
import { useBulkMoveStage } from '../queries';
import type { RejectionReason, Stage } from '../types';

/** Moves several selected applicants at once. Only stages every one of them can reach are offered. */
export function BulkMoveDialog({
  companyId,
  ids,
  stages,
  onClose,
  onDone,
}: {
  companyId: string;
  ids: string[];
  stages: Stage[];
  onClose: () => void;
  onDone: () => void;
}) {
  const options = stages.reduce<Stage[]>((acc, s, i) => (i === 0 ? nextStages(s) : acc.filter((x) => nextStages(s).includes(x))), []);
  const [toStage, setToStage] = useState<Stage | ''>(options[0] ?? '');
  const [reasonCode, setReasonCode] = useState<RejectionReason>('POSITION_FILLED');
  const [message, setMessage] = useState('');
  const [notify, setNotify] = useState(true);
  const move = useBulkMoveStage(companyId);
  const result = move.data;

  function submit() {
    if (!toStage) return;
    move.mutate(
      {
        applicationIds: ids,
        toStage,
        ...(toStage === 'REJECTED' ? { reasonCode } : {}),
        ...(message.trim() ? { messageToCandidate: message.trim() } : {}),
        notify,
      },
      { onSuccess: onDone },
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Move ${ids.length} applicant${ids.length > 1 ? 's' : ''}`}
      footer={
        result ? (
          <Button onClick={onClose}>Done</Button>
        ) : (
          <>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={!toStage} loading={move.isPending} variant={toStage === 'REJECTED' ? 'danger' : 'primary'} onClick={submit}>
              Move
            </Button>
          </>
        )
      }
    >
      {result ? (
        <Alert tone={result.failed ? 'warning' : 'success'}>
          Moved {result.moved}. {result.failed ? `${result.failed} could not be moved (their stage changed or the move is not allowed).` : ''}
        </Alert>
      ) : options.length === 0 ? (
        <Alert tone="warning">The selected applicants have no common next stage. Select applicants at the same stage.</Alert>
      ) : (
        <div className="space-y-4">
          <ErrorAlert error={move.error} />
          <Field label="Move to">
            <Select value={toStage} onChange={(e) => setToStage(e.target.value as Stage)}>
              {options.map((s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ))}
            </Select>
          </Field>
          {toStage === 'REJECTED' && (
            <Field label="Reason (never shown to students)">
              <Select value={reasonCode} onChange={(e) => setReasonCode(e.target.value as RejectionReason)}>
                {REJECT_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {label(r)}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Message to candidates" hint="Optional. Students see this.">
            <Textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} />
          </Field>
          <Checkbox label="Notify the candidates" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
        </div>
      )}
    </Modal>
  );
}

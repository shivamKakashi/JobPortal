'use client';

import { useState } from 'react';
import { Alert, ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Field, Select, Textarea } from '@/components/ui/input';
import { PageLoader } from '@/components/ui/spinner';
import { useToast } from '@/components/ui/toast';
import { useCompanyJobs } from '@/features/jobs/queries';
import { useInviteToApply } from '../queries';

/** Invites a learner to one of the company's published jobs. */
export function InviteToApplyDialog({ companyId, studentId, name, onClose }: { companyId: string; studentId: string; name: string; onClose: () => void }) {
  const jobs = useCompanyJobs(companyId, { status: 'PUBLISHED', limit: 100 });
  const [jobId, setJobId] = useState('');
  const [message, setMessage] = useState('');
  const invite = useInviteToApply(companyId, studentId);
  const toast = useToast();
  const list = jobs.data?.data ?? [];
  const chosen = jobId || list[0]?.id || '';

  return (
    <Modal
      open
      onClose={onClose}
      title={`Invite ${name} to apply`}
      description="They get an in-app notification and an email with a link to the job."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!chosen}
            loading={invite.isPending}
            onClick={() =>
              invite.mutate(
                { jobId: chosen, ...(message.trim() ? { message: message.trim() } : {}) },
                {
                  onSuccess: () => {
                    toast(`Invitation sent to ${name}`);
                    onClose();
                  },
                },
              )
            }
          >
            Send invitation
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <ErrorAlert error={invite.error} />
        {jobs.isLoading ? (
          <PageLoader />
        ) : list.length === 0 ? (
          <Alert tone="warning">You have no published jobs. Publish a job first.</Alert>
        ) : (
          <Field label="Job">
            <Select value={chosen} onChange={(e) => setJobId(e.target.value)}>
              {list.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Message" hint="Optional">
          <Textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} placeholder="We think you'd be a great fit for…" />
        </Field>
      </div>
    </Modal>
  );
}

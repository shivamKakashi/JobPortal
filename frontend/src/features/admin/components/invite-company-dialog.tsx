'use client';

import { useState } from 'react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/choice';
import { Modal } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { useInviteCompany } from '../queries';

/** Route A: emails a private registration link to a company contact. */
export function InviteCompanyDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [preApproved, setPreApproved] = useState(false);
  const invite = useInviteCompany();
  const toast = useToast();
  return (
    <Modal
      open
      onClose={onClose}
      title="Invite a company"
      description="The link is emailed to the contact and expires after the company invite period (14 days by default)."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="company-invite" loading={invite.isPending}>
            Send invitation
          </Button>
        </>
      }
    >
      <form
        id="company-invite"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          invite.mutate(
            { proposedCompanyName: name.trim(), contactEmail: email.trim(), preApproved, ...(note.trim() ? { note: note.trim() } : {}) },
            {
              onSuccess: () => {
                toast(`Invitation sent to ${email}`);
                onClose();
              },
            },
          );
        }}
      >
        <ErrorAlert error={invite.error} />
        <Field label="Company name" required>
          <Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={200} />
        </Field>
        <Field label="Contact email" required>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label="Internal note" hint="What you checked, e.g. “Website and LinkedIn checked on 30 Oct”">
          <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
        </Field>
        <Checkbox label="Pre-approve" description="Skip the review step: the company goes live once its admin verifies their email." checked={preApproved} onChange={(e) => setPreApproved(e.target.checked)} />
      </form>
    </Modal>
  );
}

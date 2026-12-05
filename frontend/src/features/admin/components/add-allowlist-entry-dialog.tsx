'use client';

import { useState } from 'react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { EMPTY_ENROLMENT, toEnrolment } from '../lib/enrolment';
import { useAddAllowlistEntry } from '../queries';
import { EnrolmentFields } from './enrolment-fields';

/** Adds one learner email to the allowlist. */
export function AddAllowlistEntryDialog({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [defaults, setDefaults] = useState(EMPTY_ENROLMENT);
  const add = useAddAllowlistEntry();
  const toast = useToast();
  return (
    <Modal
      open
      onClose={onClose}
      wide
      title="Add a learner email"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="add-entry" loading={add.isPending}>
            Add to allowlist
          </Button>
        </>
      }
    >
      <form
        id="add-entry"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate(
            { email: email.trim(), ...(firstName.trim() ? { firstName: firstName.trim() } : {}), ...(lastName.trim() ? { lastName: lastName.trim() } : {}), ...toEnrolment(defaults) },
            {
              onSuccess: () => {
                toast(`${email} can now sign up`);
                onClose();
              },
            },
          );
        }}
      >
        <ErrorAlert error={add.error} />
        <Field label="Email" required>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="First name">
            <Input value={firstName} onChange={(e) => setFirstName(e.target.value)} />
          </Field>
          <Field label="Last name">
            <Input value={lastName} onChange={(e) => setLastName(e.target.value)} />
          </Field>
        </div>
        <EnrolmentFields value={defaults} onChange={setDefaults} />
      </form>
    </Modal>
  );
}

'use client';

import { useState } from 'react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { useAddStaff } from '../queries';

/** Adds a HiLabs HR or Admin; they get an activation link. */
export function AddStaffDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'PORTAL_HR' | 'MASTER_ADMIN'>('PORTAL_HR');
  const addStaff = useAddStaff();
  const toast = useToast();
  return (
    <Modal
      open
      onClose={onClose}
      title="Add HiLabs staff"
      description="They receive an activation link to set their password."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="staff-form" loading={addStaff.isPending}>
            Send activation link
          </Button>
        </>
      }
    >
      <form
        id="staff-form"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          addStaff.mutate(
            { name: name.trim(), email: email.trim(), role },
            {
              onSuccess: () => {
                toast(`Activation link sent to ${email}`);
                onClose();
              },
            },
          );
        }}
      >
        <ErrorAlert error={addStaff.error} />
        <Field label="Name" required>
          <Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} />
        </Field>
        <Field label="Email" required>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label="Role">
          <Select value={role} onChange={(e) => setRole(e.target.value as 'PORTAL_HR')}>
            <option value="PORTAL_HR">HiLabs HR: day-to-day operations</option>
            <option value="MASTER_ADMIN">HiLabs Admin: every permission</option>
          </Select>
        </Field>
      </form>
    </Modal>
  );
}

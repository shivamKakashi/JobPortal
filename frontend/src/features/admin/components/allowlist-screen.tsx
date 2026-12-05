'use client';

import { useState } from 'react';
import { FileUp, Plus } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { routes } from '@/config/routes';
import { AddAllowlistEntryDialog } from './add-allowlist-entry-dialog';
import { AllowlistTable } from './allowlist-table';

/** /admin/allowlist: who may register as a student. Filled by imports or one email at a time. */
export function AllowlistScreen() {
  const [addOpen, setAddOpen] = useState(false);
  return (
    <>
      <PageHeader
        back={{ href: routes.admin.students, label: 'Student directory' }}
        eyebrow="HiLabs HR / Learner allowlist"
        title="Learner allowlist"
        description="Only emails on the allowlist can create a student account. Students verify their email first, then set a password."
        actions={
          <>
            <Button variant="outline" onClick={() => setAddOpen(true)}>
              <Plus className="size-4" /> Add one email
            </Button>
            <Button href={routes.admin.importLearners}>
              <FileUp className="size-4" /> Import learners
            </Button>
          </>
        }
      />
      <AllowlistTable />
      {addOpen && <AddAllowlistEntryDialog onClose={() => setAddOpen(false)} />}
    </>
  );
}

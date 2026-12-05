'use client';

import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Eye, Lock, Send } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { ErrorAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageLoader } from '@/components/ui/spinner';
import { useToast } from '@/components/ui/toast';
import { routes } from '@/config/routes';
import { useCompany } from '@/features/companies/hooks/use-company';
import { FileAvatar } from '@/features/files/components/file-avatar';
import { viewFile } from '@/features/files/lib/transfer';
import { ProfileView } from '@/features/student-profile/components/profile-view';
import { usePublicProfile } from '../queries';
import { InviteToApplyDialog } from './invite-to-apply-dialog';

/** /company/[companyId]/talent/[studentId]: a learner's current profile, resume and the invite action. */
export function TalentProfileScreen() {
  const { studentId } = useParams<{ studentId: string }>();
  const { companyId } = useCompany();
  const q = usePublicProfile(companyId, studentId);
  const [inviteOpen, setInviteOpen] = useState(false);
  const toast = useToast();

  if (q.isLoading) return <PageLoader />;
  if (!q.data) {
    return (
      <>
        <PageHeader back={{ href: routes.company.talent(companyId), label: 'Talent search' }} title="Profile not available" />
        <ErrorAlert error={q.error} />
      </>
    );
  }
  const p = q.data.data;
  const name = `${p.firstName} ${p.lastName}`;

  return (
    <>
      <PageHeader
        back={{ href: routes.company.talent(companyId), label: 'Talent search' }}
        title={
          <span className="flex items-center gap-3">
            <FileAvatar fileId={null} name={name} size="md" />
            {name}
          </span>
        }
        description={p.headline ?? undefined}
        actions={
          <>
            {p.currentResumeFileId && (
              <Button variant="outline" onClick={() => viewFile(p.currentResumeFileId!).catch((e: Error) => toast(e.message, 'error'))}>
                <Eye className="size-4" /> Resume
              </Button>
            )}
            <Button onClick={() => setInviteOpen(true)}>
              <Send className="size-4" /> Invite to apply
            </Button>
          </>
        }
      />
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Badge tone="blue">Profile {p.profileCompletion}%</Badge>
        {p.profileComplete && <Badge tone="dark">Profile complete</Badge>}
        <span className="inline-flex items-center gap-1.5 text-xs text-muted">
          <Lock className="size-3.5" /> Email, phone and date of birth are never shown in talent search. Views are logged.
        </span>
      </div>
      <ProfileView p={p} />
      {inviteOpen && <InviteToApplyDialog companyId={companyId} studentId={studentId} name={name} onClose={() => setInviteOpen(false)} />}
    </>
  );
}


import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import type { CompanyStatus } from '../types';

const TONE: Record<CompanyStatus, 'neutral' | 'blue' | 'green' | 'amber' | 'red'> = {
  PENDING_ADMIN: 'neutral',
  IN_REVIEW: 'amber',
  ACTIVE: 'green',
  REJECTED: 'red',
  SUSPENDED: 'red',
};
const TEXT: Record<CompanyStatus, string> = {
  PENDING_ADMIN: 'Pending admin',
  IN_REVIEW: 'In review',
  ACTIVE: 'Active',
  REJECTED: 'Rejected',
  SUSPENDED: 'Suspended',
};

export function CompanyStatusBadge({ status }: { status: CompanyStatus }) {
  return <Badge tone={TONE[status]}>{TEXT[status]}</Badge>;
}

/** Explains to company users why publishing, search and invites are unavailable. */
export function CompanyStatusBanner({ status }: { status: CompanyStatus }) {
  if (status === 'ACTIVE') return null;
  const text: Record<Exclude<CompanyStatus, 'ACTIVE'>, string> = {
    PENDING_ADMIN: 'Your company is waiting for its admin to verify their email.',
    IN_REVIEW: 'HiLabs is checking your company. You can prepare draft jobs; publishing, talent search and HR invites open once it is approved.',
    REJECTED: 'HiLabs did not approve this company. Contact HiLabs if you think this is a mistake.',
    SUSPENDED: 'This company is suspended. Its jobs are hidden from students. Contact HiLabs to reactivate it.',
  };
  return (
    <Alert tone={status === 'IN_REVIEW' || status === 'PENDING_ADMIN' ? 'info' : 'error'} title={`Company ${TEXT[status].toLowerCase()}`} className="mb-6">
      {text[status]}
    </Alert>
  );
}

'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Building2, Clock } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/state-message';
import { routes } from '@/config/routes';
import { useSession } from '@/features/auth/components/auth-provider';
import { label } from '@/lib/utils/format';

/** /company: jumps into the first active company, or explains why there is none yet. */
export function CompanyPickerScreen() {
  const { me, reloadMe } = useSession();
  const router = useRouter();
  const memberships = me?.memberships ?? [];
  const active = memberships.find((m) => m.status === 'ACTIVE');

  useEffect(() => {
    if (active) router.replace(routes.company.overview(active.companyId));
  }, [active, router]);

  if (active) return null;
  return (
    <>
      <PageHeader eyebrow="Company" title="Your company access" />
      <Card>
        {memberships.length === 0 ? (
          <EmptyState icon={<Building2 className="size-5" />} title="You are not part of a company yet">
            Ask your company admin to invite you, or contact HiLabs.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {memberships.map((m) => (
              <li key={m.companyId} className="flex flex-wrap items-center gap-4 px-5 py-4">
                <Clock className="size-5 text-muted" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{m.companyName}</div>
                  <div className="text-xs text-muted">
                    {label(m.role)} · company {label(m.companyStatus)}
                  </div>
                </div>
                <Badge tone={m.status === 'PENDING' ? 'amber' : 'red'}>{m.status === 'PENDING' ? 'Waiting for approval' : label(m.status)}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {memberships.some((m) => m.status === 'PENDING') && (
        <Alert tone="info" className="mt-4" title="Waiting for your company admin">
          A company admin needs to approve your access. We email you when they do.
          <div className="mt-3">
            <Button size="sm" variant="outline" onClick={() => reloadMe()}>
              Check again
            </Button>
          </div>
        </Alert>
      )}
    </>
  );
}

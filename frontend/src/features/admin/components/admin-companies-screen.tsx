'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Building2, Mail, Plus, Search } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { LoadMore } from '@/components/ui/load-more';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/state-message';
import { Tabs } from '@/components/ui/tabs';
import { routes } from '@/config/routes';
import { CompanyStatusBadge } from '@/features/companies/components/company-status';
import type { CompanyStatus } from '@/features/companies/types';
import { formatDate, label } from '@/lib/utils/format';
import { useAdminCompanyPages } from '../queries';

/** /admin/companies?status=…: every partner company, by status. */
const TABS: { value: CompanyStatus | 'ALL'; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'IN_REVIEW', label: 'In review' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'PENDING_ADMIN', label: 'Pending admin' },
  { value: 'SUSPENDED', label: 'Suspended' },
  { value: 'REJECTED', label: 'Rejected' },
];

export function AdminCompaniesScreen() {
  return (
    <Suspense fallback={<PageLoader />}>
      <AdminCompanies />
    </Suspense>
  );
}

function AdminCompanies() {
  const params = useSearchParams();
  const router = useRouter();
  const status = (params.get('status') as CompanyStatus | null) ?? 'ALL';
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);

  const list = useAdminCompanyPages({ status: status === 'ALL' ? undefined : status, query: query || undefined, limit: 25 });

  return (
    <>
      <PageHeader
        eyebrow="Partners"
        title="Companies"
        description="Every partner company. HiLabs HR sees the companies assigned to them."
        actions={
          <>
            <Button href={routes.admin.invitations} variant="outline">
              <Mail className="size-4" /> Invite by link
            </Button>
            <Button href={routes.admin.newCompany}>
              <Plus className="size-4" /> Add company
            </Button>
          </>
        }
      />
      <Tabs tabs={TABS} value={status} onChange={(v) => router.replace(v === 'ALL' ? routes.admin.companies : routes.admin.companiesWithStatus(v))} />
      <div className="relative mb-4 max-w-md">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search company name" className="pl-9" />
      </div>
      <ErrorAlert error={list.error} />
      <Card>
        {list.isLoading ? (
          <PageLoader />
        ) : list.items.length === 0 ? (
          <EmptyState icon={<Building2 className="size-5" />} title="No companies here" />
        ) : (
          <Table head={['Company', 'Status', 'Route', 'Contact reveal', 'Created']}>
            {list.items.map((c) => (
              <tr key={c.companyId} className="hover:bg-paper/60">
                <td className="px-4 py-3">
                  <Link href={routes.admin.company(c.companyId)} className="font-medium hover:text-brand">
                    {c.name}
                  </Link>
                  <div className="text-xs text-muted">{[c.location, c.website].filter(Boolean).join(' · ') || '—'}</div>
                </td>
                <td className="px-4 py-3">
                  <CompanyStatusBadge status={c.status} />
                </td>
                <td className="px-4 py-3 text-muted">{c.onboardingRoute === 'INVITE_LINK' ? 'Invite link' : 'HiLabs created'}</td>
                <td className="px-4 py-3 text-muted">{label(c.contactRevealStage)}</td>
                <td className="px-4 py-3 text-muted">{formatDate(c.createdAt)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <LoadMore hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()} />
    </>
  );
}

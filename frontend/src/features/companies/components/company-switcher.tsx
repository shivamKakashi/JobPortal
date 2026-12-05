'use client';

import { useRouter } from 'next/navigation';
import { routes } from '@/config/routes';
import { useSession } from '@/features/auth/components/auth-provider';
import { useCurrentCompanyId } from '@/features/auth/use-current-company';
import { label } from '@/lib/utils/format';

/** Sidebar header for company users: the company they are working in, with a switcher if they belong to several. */
export function CompanySwitcher() {
  const { me } = useSession();
  const companyId = useCurrentCompanyId();
  const router = useRouter();
  if (!me || !companyId) return null;
  const active = (me.memberships ?? []).filter((m) => m.status === 'ACTIVE');
  const current = active.find((m) => m.companyId === companyId);
  return (
    <div className="mx-4 mb-4 rounded-lg border border-line px-3 py-2.5">
      <div className="text-xs text-muted">Company</div>
      {active.length > 1 ? (
        <select
          value={companyId}
          onChange={(e) => router.push(routes.company.overview(e.target.value))}
          className="mt-0.5 w-full bg-transparent text-sm font-semibold text-ink outline-none"
        >
          {active.map((m) => (
            <option key={m.companyId} value={m.companyId}>
              {m.companyName}
            </option>
          ))}
        </select>
      ) : (
        <div className="mt-0.5 truncate text-sm font-semibold">{current?.companyName}</div>
      )}
      <div className="mt-0.5 text-xs text-muted">{current ? label(current.role) : ''}</div>
    </div>
  );
}

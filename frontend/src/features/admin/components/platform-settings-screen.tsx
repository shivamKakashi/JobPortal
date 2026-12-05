'use client';

import { PageHeader } from '@/components/layout/page-header';
import { Alert } from '@/components/ui/alert';
import { useSession } from '@/features/auth/components/auth-provider';
import { FeatureFlagList } from './feature-flag-list';
import { PlatformSettingsForm } from './platform-settings-form';
import { SearchFilterPresets } from './search-filter-presets';

/** /admin/settings: platform rules, feature flags and search presets. HiLabs HR can only read the rules. */
export function PlatformSettingsScreen() {
  const { me } = useSession();
  const isMaster = me?.role === 'MASTER_ADMIN';
  return (
    <>
      <PageHeader eyebrow="HiLabs Admin" title="Platform settings" description="Every change is written to the audit log with the old and new value." />
      {!isMaster && <Alert tone="info" className="mb-6">HiLabs HR can read these settings; only the HiLabs Admin can change them.</Alert>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <PlatformSettingsForm readOnly={!isMaster} />
        <div className="space-y-6">{isMaster && <FeatureFlagList />}</div>
      </div>
      {isMaster && <SearchFilterPresets />}
    </>
  );
}

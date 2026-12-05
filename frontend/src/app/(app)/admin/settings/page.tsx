import type { Metadata } from 'next';
import { PlatformSettingsScreen } from '@/features/admin/components/platform-settings-screen';

export const metadata: Metadata = { title: 'Platform settings' };

export default function Page() {
  return <PlatformSettingsScreen />;
}

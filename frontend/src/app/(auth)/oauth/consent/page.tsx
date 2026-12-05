import type { Metadata } from 'next';
import { OAuthConsentScreen } from '@/features/account/components/oauth-consent-screen';

export const metadata: Metadata = { title: 'Connect an app' };

export default function Page() {
  return <OAuthConsentScreen />;
}

import { Suspense, type ReactNode } from 'react';
import { PageLoader } from '@/components/ui/spinner';
import { AuthFrame } from '@/features/auth/components/auth-frame';

/** Signed-out pages: sign-in, sign-up and the links sent by email. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <AuthFrame>
      <Suspense fallback={<PageLoader />}>{children}</Suspense>
    </AuthFrame>
  );
}

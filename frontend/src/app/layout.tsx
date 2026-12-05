import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { Suspense, type ReactNode } from 'react';
import { PageLoader } from '@/components/ui/spinner';
import { ToastProvider } from '@/components/ui/toast';
import { site } from '@/config/site';
import { AuthProvider } from '@/features/auth/components/auth-provider';
import { QueryProvider } from '@/lib/query/query-provider';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: site.name, template: `%s · ${site.name}` },
  description: site.description,
  icons: { icon: '/icon.svg' },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen">
        <QueryProvider>
          <ToastProvider>
            <AuthProvider>
              {/* Screens read the URL (params, search params) in the browser, which needs a Suspense boundary. */}
              <Suspense fallback={<PageLoader label={`Loading ${site.name}…`} />}>{children}</Suspense>
            </AuthProvider>
          </ToastProvider>
        </QueryProvider>
      </body>
    </html>
  );
}

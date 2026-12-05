import Link from 'next/link';
import { LogoMark } from '@/components/layout/logo';
import { routes } from '@/config/routes';

/** Shown for any URL that matches no route. */
export function NotFoundScreen() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-paper px-6 text-center">
      <LogoMark className="size-14 text-lg" />
      <p className="mt-8 text-sm font-semibold tracking-[0.2em] text-brand uppercase">404</p>
      <h1 className="mt-2 text-3xl font-bold text-ink">This page does not exist</h1>
      <p className="mt-2 max-w-md text-sm text-muted">The link may be old, or the page may be available only to another kind of account.</p>
      <Link href={routes.home} className="mt-8 inline-flex h-11 items-center rounded-md bg-brand px-5 text-sm font-medium text-white hover:bg-brand-600">
        Back to HiLabs Careers
      </Link>
    </div>
  );
}

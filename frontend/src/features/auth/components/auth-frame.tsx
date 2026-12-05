import type { ReactNode } from 'react';
import { Logo } from '@/components/layout/logo';
import { site } from '@/config/site';

/** Split screen used by every signed-out page: brand panel on the left, the form on the right. */
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <aside className="relative hidden overflow-hidden bg-navy text-white lg:flex lg:flex-col lg:justify-between lg:p-12">
        <Logo inverted href="/" size="lg" />
        <div className="max-w-md">
          <p className="text-sm font-semibold tracking-[0.18em] text-brand uppercase">{site.organisation}</p>
          <h2 className="mt-3 text-4xl leading-tight font-bold">
            Where HiLabs learners meet the companies hiring them.
          </h2>
          <p className="mt-4 text-white/65">
            A closed placement platform: only HiLabs learners and verified HiLabs partner companies. Build your profile once, apply in a click, and follow every step.
          </p>
        </div>
        <div className="flex items-center gap-6 text-xs text-white/45">
          <span>Verified partners only</span>
          <span className="size-1 bg-brand" />
          <span>Your contact details stay private until shortlisted</span>
        </div>
      </aside>
      <main className="flex flex-col bg-white">
        <div className="flex items-center justify-between px-6 py-5 lg:hidden">
          <Logo />
        </div>
        <div className="flex flex-1 items-center justify-center px-6 py-10">
          <div className="w-full max-w-md">{children}</div>
        </div>
        <footer className="px-6 py-5 text-center text-xs text-muted">
          © {new Date().getFullYear()} {site.organisation} · {site.name}
        </footer>
      </main>
    </div>
  );
}

export function AuthHeading({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-7">
      <h1 className="text-[28px] leading-tight font-bold text-ink">{title}</h1>
      {children && <p className="mt-2 text-sm text-muted">{children}</p>}
    </div>
  );
}

export function AuthFooterLink({ children }: { children: ReactNode }) {
  return <p className="mt-6 text-center text-sm text-muted">{children}</p>;
}

export function SuccessPanel({ title, children, action }: { title: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-paper/60 p-6">
      <div className="mb-3 grid size-10 place-items-center rounded-sm bg-brand text-white">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.5">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </div>
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="mt-1 text-sm text-muted">{children}</div>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

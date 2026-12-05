'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, BadgeCheck, Building2, ClipboardCheck, GraduationCap, Lock, Search, ShieldCheck, UserRoundCheck } from 'lucide-react';
import { Logo } from '@/components/layout/logo';
import { Button } from '@/components/ui/button';
import { routes } from '@/config/routes';
import { useSession } from '@/features/auth/components/auth-provider';
import { homeFor } from '@/features/auth/home-route';

/** Public landing page at `/`. Signed-in users get a link to their own home. */
export function LandingScreen() {
  const { status, me } = useSession();
  const signedIn = status === 'signed-in' && me;

  return (
    <div className="min-h-screen bg-white">
      <header className="absolute inset-x-0 top-0 z-10">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
          <Logo inverted />
          <nav className="flex items-center gap-2">
            {signedIn ? (
              <Button href={homeFor(me)} variant="primary">
                Open dashboard <ArrowRight className="size-4" />
              </Button>
            ) : (
              <>
                <Link href={routes.auth.signIn} className="hidden px-3 py-2 text-sm font-medium text-white/80 hover:text-white sm:block">
                  Sign in
                </Link>
                <Button href={routes.auth.register} variant="light">
                  Student sign-up
                </Button>
              </>
            )}
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden bg-navy text-white">
        <div className="relative mx-auto grid max-w-7xl gap-12 px-6 pt-36 pb-24 lg:grid-cols-[1.15fr_1fr] lg:pt-44 lg:pb-32">
          <div>
            <p className="text-sm font-semibold tracking-[0.2em] text-brand uppercase">HiLabs Careers</p>
            <h1 className="mt-4 text-4xl leading-[1.08] font-bold sm:text-6xl">
              Human talent.
              <br />
              <span className="text-brand">Intelligent</span> hiring.
            </h1>
            <p className="mt-6 max-w-xl text-lg text-white/70">
              The placement platform for HiLabs learners and HiLabs partner companies. Build one profile, apply in a click, and follow every application from Applied to Hired.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Button href={signedIn ? homeFor(me) : '/register'} size="lg">
                {signedIn ? 'Go to my dashboard' : "I'm a HiLabs learner"} <ArrowRight className="size-4" />
              </Button>
              {!signedIn && (
                <Button href={routes.auth.signIn} size="lg" variant="inverse">
                  Sign in
                </Button>
              )}
            </div>
          </div>

          <div className="relative hidden lg:block">
            <HeroPreview />
          </div>
        </div>
      </section>

      {/* Audiences */}
      <section className="mx-auto max-w-7xl px-6 py-20">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold tracking-[0.18em] text-brand uppercase">One closed platform</p>
          <h2 className="mt-2 text-3xl font-bold text-ink sm:text-4xl">Built for the three people in every placement</h2>
        </div>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          <Audience
            icon={<GraduationCap className="size-5" />}
            title="Learners"
            points={['Profile score shows exactly what to add', 'Apply with your current resume in one click', 'Track every stage and withdraw any time before an offer is final']}
          />
          <Audience
            icon={<Building2 className="size-5" />}
            title="Partner companies"
            points={['Post jobs with mandatory skills and eligibility', 'See who qualifies before you open a profile', 'Shortlist, interview and hire in one pipeline']}
          />
          <Audience
            icon={<ShieldCheck className="size-5" />}
            title="The HiLabs team"
            points={['Import learner lists and onboard companies', 'Approve partners after a background check', 'Settings, flags and a full audit log']}
          />
        </div>
      </section>

      {/* How it works */}
      <section className="border-y border-line bg-paper">
        <div className="mx-auto max-w-7xl px-6 py-20">
          <h2 className="text-3xl font-bold text-ink">How it works for learners</h2>
          <ol className="mt-10 grid gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-4">
            {[
              { icon: UserRoundCheck, t: 'Activate', d: 'Enter the email HiLabs has on file. We send a link to set your password.' },
              { icon: ClipboardCheck, t: 'Complete your profile', d: 'Reach 50% to apply and 80% to appear in recruiter talent search.' },
              { icon: Search, t: 'Find and apply', d: 'Search open roles from verified partners and apply with your resume.' },
              { icon: BadgeCheck, t: 'Get hired', d: 'Follow each stage. Your contact details unlock only when you are shortlisted.' },
            ].map((s, i) => (
              <li key={s.t} className="bg-white p-6">
                <div className="flex items-center gap-3">
                  <span className="grid size-9 place-items-center rounded-sm bg-navy text-sm font-bold text-white">{i + 1}</span>
                  <s.icon className="size-5 text-brand" />
                </div>
                <h3 className="mt-4 font-semibold text-ink">{s.t}</h3>
                <p className="mt-1 text-sm text-muted">{s.d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Org */}
      <section className="mx-auto grid max-w-7xl items-center gap-10 px-6 py-20 md:grid-cols-2">
        <Image src="/brand/hilabs-logo.png" alt="Human Intelligence Labs" width={520} height={520} className="mx-auto h-auto w-full max-w-[420px]" />
        <div>
          <p className="text-sm font-semibold tracking-[0.18em] text-brand uppercase">By Human Intelligence Labs</p>
          <h2 className="mt-2 text-3xl font-bold text-ink">Private by design</h2>
          <ul className="mt-6 space-y-4 text-sm text-muted">
            <li className="flex gap-3">
              <Lock className="mt-0.5 size-4 shrink-0 text-brand" /> Only HiLabs learners and HiLabs-verified companies can sign in. There is no public job board.
            </li>
            <li className="flex gap-3">
              <Lock className="mt-0.5 size-4 shrink-0 text-brand" /> Recruiters never see your email or phone in talent search, only after they shortlist you.
            </li>
            <li className="flex gap-3">
              <Lock className="mt-0.5 size-4 shrink-0 text-brand" /> Every upload is virus-scanned and every staff action is written to an audit log.
            </li>
          </ul>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button href={routes.auth.register}>Activate student account</Button>
            <Button href={routes.auth.signIn} variant="outline">
              Sign in
            </Button>
          </div>
        </div>
      </section>

      <footer className="bg-navy text-white/60">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-8 text-sm">
          <Logo inverted />
          <span>© {new Date().getFullYear()} Human Intelligence Labs. Companies join by invitation.</span>
        </div>
      </footer>
    </div>
  );
}

function Audience({ icon, title, points }: { icon: React.ReactNode; title: string; points: string[] }) {
  return (
    <div className="rounded-lg border border-line bg-white p-6">
      <div className="grid size-10 place-items-center rounded-sm bg-navy text-white">{icon}</div>
      <h3 className="mt-5 text-lg font-bold text-ink">{title}</h3>
      <ul className="mt-3 space-y-2 text-sm text-muted">
        {points.map((p) => (
          <li key={p} className="flex gap-2">
            <span className="mt-2 size-1.5 shrink-0 bg-brand" />
            {p}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A static product preview: a job card and an application timeline. */
function HeroPreview() {
  return (
    <div className="relative">
      <div className="rounded-lg bg-white p-6 text-ink shadow-2xl">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-xs font-medium text-muted">Northstar Analytics · Pune</div>
            <div className="mt-1 text-lg font-bold">Backend Developer Intern</div>
          </div>
          <span className="rounded-sm bg-success-50 px-2 py-0.5 text-xs font-medium text-success">Qualified</span>
        </div>
        <div className="mt-4 flex flex-wrap gap-1.5">
          {['Node.js', 'PostgreSQL', 'Docker'].map((s) => (
            <span key={s} className="rounded-sm bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">
              {s}
            </span>
          ))}
        </div>
        <div className="mt-6 space-y-3">
          {[
            ['Applied', true],
            ['Shortlisted', true],
            ['Interview', true],
            ['Offered', false],
          ].map(([s, done]) => (
            <div key={s as string} className="flex items-center gap-3 text-sm">
              <span className={`size-3 ${done ? 'bg-brand' : 'border-2 border-line'}`} />
              <span className={done ? 'font-medium' : 'text-muted'}>{s}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="absolute -right-6 -bottom-10 rounded-lg bg-brand px-5 py-4 text-white shadow-xl">
        <div className="text-xs text-white/75">Profile score</div>
        <div className="text-3xl font-bold">86%</div>
        <div className="text-xs text-white/80">Placement ready</div>
      </div>
    </div>
  );
}

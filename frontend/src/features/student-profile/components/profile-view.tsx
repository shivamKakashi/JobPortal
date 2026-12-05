import { ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader } from '@/components/ui/card';
import { experienceText, formatDate, label } from '@/lib/utils/format';
import { dateRange as span } from '../lib/profile-fields';
import type { ProfileSnapshot } from '../types';

/** Read-only student profile, used for application snapshots and talent-search profiles. */
export function ProfileView({ p }: { p: Omit<ProfileSnapshot, 'program'> & { program: { name: string; code: string } | null } }) {
  const links = Object.entries(p.profileData ?? {}).filter(([, v]) => !!v) as [string, string][];
  return (
    <div className="space-y-6">
      <Card className="p-5">
        <div className="flex flex-wrap gap-2">
          <Badge tone="dark">{label(p.learnerType)}</Badge>
          {p.program && <Badge tone="blue">{p.program.name}</Badge>}
          {p.cohort && <Badge>Cohort {p.cohort}</Badge>}
          {p.batchYear && <Badge>Batch {p.batchYear}</Badge>}
          <Badge>{p.experienceLevel === 'FRESHER' ? 'Fresher' : experienceText(p.totalExperienceMonths)}</Badge>
          {p.location && <Badge>{p.location}</Badge>}
        </div>
        {p.bio && <p className="mt-4 text-sm leading-relaxed whitespace-pre-line text-ink/85">{p.bio}</p>}
        {links.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-4 text-sm">
            {links.map(([k, v]) => (
              <a key={k} href={v} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand hover:underline">
                {label(k.replace(/Url$/, ''))} <ExternalLink className="size-3.5" />
              </a>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="Skills" />
        <div className="flex flex-wrap gap-1.5 p-5">
          {p.skills.length ? p.skills.map((s) => <Badge key={s.skillId} tone="blue">{s.name}</Badge>) : <span className="text-sm text-muted">None listed</span>}
        </div>
      </Card>

      <Section title="Experience" empty={p.experienceLevel === 'FRESHER' ? 'Fresher' : 'None listed'}>
        {p.experiences.map((e) => (
          <Entry key={e.id} title={`${e.title} · ${e.companyName}`} meta={`${label(e.type)} · ${span(e.startDate, e.endDate, e.isCurrent)}`} body={e.description} />
        ))}
      </Section>
      <Section title="Education">
        {p.educations.map((e) => (
          <Entry
            key={e.id}
            title={e.institution}
            meta={`${[e.degree, e.fieldOfStudy].filter(Boolean).join(', ')}${e.degree || e.fieldOfStudy ? ' · ' : ''}${span(e.startDate, e.endDate)}${e.grade ? ` · ${e.grade}` : ''}`}
            body={e.description}
          />
        ))}
      </Section>
      <Section title="Projects">
        {p.projects.map((pr) => (
          <Entry
            key={pr.id}
            title={pr.title}
            meta={pr.technologies?.join(' · ')}
            body={pr.description}
            link={pr.url ?? pr.repoUrl ?? undefined}
          />
        ))}
      </Section>
      <Section title="Certifications">
        {p.certifications.map((c) => (
          <Entry key={c.id} title={c.name} meta={[c.issuer, c.issueDate && formatDate(c.issueDate)].filter(Boolean).join(' · ')} link={c.credentialUrl ?? undefined} />
        ))}
      </Section>
    </div>
  );
}

function Section({ title, children, empty = 'None listed' }: { title: string; children: ReactNode[]; empty?: string }) {
  return (
    <Card>
      <CardHeader title={title} />
      {children.length ? <ul className="divide-y divide-line">{children}</ul> : <p className="px-5 py-4 text-sm text-muted">{empty}</p>}
    </Card>
  );
}

function Entry({ title, meta, body, link }: { title: string; meta?: string | null; body?: string | null; link?: string }) {
  return (
    <li className="px-5 py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="font-medium">{title}</div>
        {link && (
          <a href={link} target="_blank" rel="noreferrer" className="shrink-0 text-brand" aria-label="Open link">
            <ExternalLink className="size-4" />
          </a>
        )}
      </div>
      {meta && <div className="text-xs text-muted">{meta}</div>}
      {body && <p className="mt-1.5 text-sm text-ink/80">{body}</p>}
    </li>
  );
}

'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { Award, Briefcase, FolderGit2, GraduationCap } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { KeyValue } from '@/components/ui/key-value';
import { PageHeader } from '@/components/layout/page-header';
import { PageLoader } from '@/components/ui/spinner';
import { Tabs } from '@/components/ui/tabs';
import { routes } from '@/config/routes';
import { FileAvatar } from '@/features/files/components/file-avatar';
import { experienceText, formatDate, label } from '@/lib/utils/format';
import { COMPLETION_LABEL, PROFILE_TABS, type ProfileTab } from '../lib/completion';
import { CERTIFICATION_FIELDS, EDUCATION_FIELDS, EXPERIENCE_FIELDS, PROJECT_FIELDS, dateRange as range } from '../lib/profile-fields';
import { useProfileCompletion, useStudentProfile } from '../queries';
import type { Certification, Education, Experience, Project } from '../types';
import { CollectionSection } from './collection-section';
import { CompletionCard } from './completion-card';
import { DetailsForm } from './details-form';
import { PreferencesForm } from './preferences-form';
import { ResumesPanel } from './resumes-panel';
import { SkillsPanel } from './skills-panel';

/** /profile?tab=…: the student's profile editor with the score alongside. */
export function ProfileScreen() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Profile />
    </Suspense>
  );
}

function Profile() {
  const params = useSearchParams();
  const router = useRouter();
  const tab: ProfileTab = PROFILE_TABS.find((t) => t.value === params.get('tab'))?.value ?? 'details';
  const setTab = (t: ProfileTab) => router.replace(routes.student.profileTab(t), { scroll: false });

  const profile = useStudentProfile();
  const completion = useProfileCompletion();

  if (profile.isLoading || !profile.data) return <PageLoader />;
  const p = profile.data.data;
  const tag = COMPLETION_LABEL[p.completionLabel];

  return (
    <>
      {params.get('welcome') && (
        <Alert tone="success" title="Your account is ready" className="mb-6">
          Fill in your profile to reach {completion.data?.data.thresholds.apply ?? 50}% and start applying. Each section below shows what it is worth.
        </Alert>
      )}
      <PageHeader eyebrow="My profile" title={`${p.firstName} ${p.lastName}`} description={p.headline ?? 'Add a headline so recruiters know what you do.'} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <Tabs tabs={PROFILE_TABS.map((t) => ({ ...t }))} value={tab} onChange={setTab} />

          {tab === 'details' && <DetailsForm key={p.updatedAt} profile={p} etag={profile.data.etag} />}

          {tab === 'education' && (
            <CollectionSection<Education & { id: string } & Record<string, unknown>>
              kind="educations"
              title="Education"
              description="Worth 20%. At least one entry with institution and start date."
              noun="education"
              emptyIcon={<GraduationCap className="size-5" />}
              emptyText="Add your college, degree or HiLabs program."
              fields={EDUCATION_FIELDS}
              render={(e) => (
                <>
                  <div className="font-medium">{e.institution}</div>
                  <div className="text-sm text-muted">{[e.degree, e.fieldOfStudy].filter(Boolean).join(', ') || '—'}</div>
                  <div className="mt-1 text-xs text-muted">
                    {range(e.startDate, e.endDate)}
                    {e.grade && ` · Grade ${e.grade}`}
                  </div>
                </>
              )}
            />
          )}

          {tab === 'experience' && (
            <div className="space-y-4">
              <Alert tone="info">
                Choose <strong>Fresher</strong> or <strong>Experienced</strong> on the Details tab. Freshers get the full 20% without entries. Total experience is calculated from these entries; internships do not count towards it.
              </Alert>
              <CollectionSection<Experience & Record<string, unknown>>
                kind="experiences"
                title="Experience"
                description={`Total counted: ${experienceText(p.totalExperienceMonths)}`}
                noun="experience"
                emptyIcon={<Briefcase className="size-5" />}
                emptyText="Add jobs, internships and freelance work."
                fields={EXPERIENCE_FIELDS}
                  render={(e) => (
                  <>
                    <div className="flex flex-wrap items-center gap-2 font-medium">
                      {e.title} <Badge>{label(e.type)}</Badge>
                    </div>
                    <div className="text-sm text-muted">
                      {e.companyName}
                      {e.location && ` · ${e.location}`}
                    </div>
                    <div className="mt-1 text-xs text-muted">{range(e.startDate, e.endDate, e.isCurrent)}</div>
                    {e.description && <p className="mt-2 text-sm text-ink/80">{e.description}</p>}
                  </>
                )}
              />
            </div>
          )}

          {tab === 'projects' && (
            <CollectionSection<Project & Record<string, unknown>>
              kind="projects"
              title="Projects"
              description="Worth 15%. At least one project with a title and description."
              noun="project"
              emptyIcon={<FolderGit2 className="size-5" />}
              emptyText="Show what you have built: capstones, hackathons, side projects."
              fields={PROJECT_FIELDS}
              render={(pr) => (
                <>
                  <div className="font-medium">{pr.title}</div>
                  {pr.description && <p className="mt-1 text-sm text-ink/80">{pr.description}</p>}
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {pr.technologies.map((t) => (
                      <Badge key={t} tone="blue">
                        {t}
                      </Badge>
                    ))}
                  </div>
                  <div className="mt-2 flex gap-4 text-xs">
                    {pr.url && (
                      <a href={pr.url} target="_blank" rel="noreferrer" className="text-brand hover:underline">
                        Live link
                      </a>
                    )}
                    {pr.repoUrl && (
                      <a href={pr.repoUrl} target="_blank" rel="noreferrer" className="text-brand hover:underline">
                        Repository
                      </a>
                    )}
                  </div>
                </>
              )}
            />
          )}

          {tab === 'skills' && <SkillsPanel />}
          {tab === 'resumes' && <ResumesPanel />}

          {tab === 'certifications' && (
            <CollectionSection<Certification & Record<string, unknown>>
              kind="certifications"
              title="Certifications"
              description="Optional. Not part of the score, but recruiters see them."
              noun="certification"
              emptyIcon={<Award className="size-5" />}
              emptyText="Add courses and certificates you have earned."
              fields={CERTIFICATION_FIELDS}
              render={(c) => (
                <>
                  <div className="font-medium">{c.name}</div>
                  <div className="text-sm text-muted">{c.issuer ?? '—'}</div>
                  <div className="mt-1 text-xs text-muted">
                    {c.issueDate ? `Issued ${formatDate(c.issueDate)}` : ''}
                    {c.credentialUrl && (
                      <a href={c.credentialUrl} target="_blank" rel="noreferrer" className="ml-3 text-brand hover:underline">
                        View credential
                      </a>
                    )}
                  </div>
                </>
              )}
            />
          )}

          {tab === 'preferences' && <PreferencesForm />}
        </div>

        <aside className="space-y-4">
          <Card className="flex items-center gap-4 p-5">
            <FileAvatar fileId={p.profilePhotoFileId} name={`${p.firstName} ${p.lastName}`} />
            <div className="min-w-0">
              <div className="truncate font-semibold">
                {p.firstName} {p.lastName}
              </div>
              <div className="truncate text-xs text-muted">{p.email}</div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <Badge tone={tag.tone}>{tag.text}</Badge>
                {!p.discoverable && <Badge tone="amber">Hidden from search</Badge>}
              </div>
            </div>
          </Card>
          {completion.data && <CompletionCard completion={completion.data.data} compact onSection={setTab} />}
          <Card className="p-5">
            <div className="mb-3 text-xs font-medium tracking-wide text-muted uppercase">Enrolment (set by HiLabs)</div>
            <KeyValue
              items={[
                ['Learner type', label(p.learnerType)],
                ['Program', p.program ? `${p.program.name} (${p.program.code})` : '—'],
                ['Cohort', p.cohort],
                ['Batch year', p.batchYear],
              ]}
            />
          </Card>
        </aside>
      </div>
    </>
  );
}


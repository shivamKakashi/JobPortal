'use client';

import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Upload } from 'lucide-react';
import { ErrorAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Toggle } from '@/components/ui/choice';
import { Field, Input, Textarea } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { FileAvatar } from '@/features/files/components/file-avatar';
import { FILE_RULES } from '@/features/files/lib/rules';
import { uploadFile } from '@/features/files/lib/transfer';
import { cn } from '@/lib/utils/cn';
import { useUpdateProfile } from '../queries';
import type { StudentProfile, StudentProfileUpdate } from '../types';

/** Details tab: name, contact, bio, photo, experience level, links and talent-search visibility. */
export function DetailsForm({ profile, etag }: { profile: StudentProfile; etag: string | null }) {
  const init = () => ({
    firstName: profile.firstName,
    lastName: profile.lastName,
    phone: profile.phone ?? '',
    headline: profile.headline ?? '',
    bio: profile.bio ?? '',
    location: profile.location ?? '',
    dateOfBirth: profile.dateOfBirth ?? '',
    githubUrl: profile.profileData.githubUrl ?? '',
    linkedinUrl: profile.profileData.linkedinUrl ?? '',
    portfolioUrl: profile.profileData.portfolioUrl ?? '',
  });
  const [f, setF] = useState(init);
  const [level, setLevel] = useState(profile.experienceLevel);
  const [discoverable, setDiscoverable] = useState(profile.discoverable);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState<string | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const update = useUpdateProfile();
  const toast = useToast();

  const set = (k: keyof typeof f) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((s) => ({ ...s, [k]: e.target.value }));
  const orNull = (v: string) => (v.trim() ? v.trim() : null);

  async function patch(body: StudentProfileUpdate, message: string) {
    await update.mutateAsync({ body, etag });
    toast(message);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const links: Record<string, string> = {};
      if (f.githubUrl.trim()) links.githubUrl = f.githubUrl.trim();
      if (f.linkedinUrl.trim()) links.linkedinUrl = f.linkedinUrl.trim();
      if (f.portfolioUrl.trim()) links.portfolioUrl = f.portfolioUrl.trim();
      await patch(
        {
          firstName: f.firstName.trim(),
          lastName: f.lastName.trim(),
          phone: orNull(f.phone),
          headline: orNull(f.headline),
          bio: orNull(f.bio),
          location: orNull(f.location),
          dateOfBirth: orNull(f.dateOfBirth),
          profileData: links,
          experienceLevel: level,
          discoverable,
        },
        'Profile saved',
      );
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function changePhoto(file: File) {
    setError(null);
    try {
      const info = await uploadFile(file, 'PROFILE_PHOTO', setPhotoBusy);
      await patch({ profilePhotoFileId: info.fileId }, 'Photo updated');
    } catch (err) {
      setError(err);
    } finally {
      setPhotoBusy(null);
    }
  }

  return (
    <form onSubmit={save} className="space-y-6">
      <ErrorAlert error={error} />
      <Card>
        <CardHeader title="Personal details" description="Worth 15%: 2.5% each for name, phone, headline, bio and location." />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <div className="flex items-center gap-4 sm:col-span-2">
            <FileAvatar fileId={profile.profilePhotoFileId} name={`${profile.firstName} ${profile.lastName}`} />
            <div>
              <input
                ref={photoInput}
                type="file"
                accept={FILE_RULES.PROFILE_PHOTO.accept}
                className="hidden"
                onChange={(e) => e.target.files?.[0] && changePhoto(e.target.files[0])}
              />
              <Button type="button" variant="outline" size="sm" loading={!!photoBusy} onClick={() => photoInput.current?.click()}>
                <Upload className="size-4" /> {photoBusy ?? (profile.profilePhotoFileId ? 'Change photo' : 'Upload photo')}
              </Button>
              <p className="mt-1 text-xs text-muted">{FILE_RULES.PROFILE_PHOTO.label}. Worth 5%.</p>
            </div>
          </div>
          <Field label="First name" required>
            <Input value={f.firstName} onChange={set('firstName')} required maxLength={100} />
          </Field>
          <Field label="Last name" required>
            <Input value={f.lastName} onChange={set('lastName')} required maxLength={100} />
          </Field>
          <Field label="Headline" className="sm:col-span-2" hint="One line, e.g. “Full-stack developer · React, Node.js”">
            <Input value={f.headline} onChange={set('headline')} maxLength={200} />
          </Field>
          <Field label="About you" className="sm:col-span-2" hint={`${f.bio.length}/3000`}>
            <Textarea value={f.bio} onChange={set('bio')} rows={5} maxLength={3000} />
          </Field>
          <Field label="Phone" hint="Only shown to companies after they shortlist you.">
            <Input type="tel" value={f.phone} onChange={set('phone')} placeholder="+91…" />
          </Field>
          <Field label="Location">
            <Input value={f.location} onChange={set('location')} placeholder="City, State" maxLength={200} />
          </Field>
          <Field label="Date of birth" hint="Never shown to recruiters.">
            <Input type="date" value={f.dateOfBirth} onChange={set('dateOfBirth')} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Experience level" description="Worth 20%. Freshers earn it in full; experienced learners need at least one entry." />
        <div className="grid gap-3 p-5 sm:grid-cols-2">
          {(['FRESHER', 'EXPERIENCED'] as const).map((v) => (
            <button
              type="button"
              key={v}
              onClick={() => setLevel(v)}
              className={cn('rounded-sm border-2 p-4 text-left transition-colors', level === v ? 'border-brand bg-brand-50' : 'border-line hover:border-ink/30')}
            >
              <div className="font-semibold">{v === 'FRESHER' ? 'I have no prior experience' : 'I have work experience'}</div>
              <div className="mt-0.5 text-xs text-muted">{v === 'FRESHER' ? 'Internships can still be listed.' : 'Add your roles on the Experience tab.'}</div>
            </button>
          ))}
        </div>
      </Card>

      <Card>
        <CardHeader title="Links" description="Optional, shown to recruiters." />
        <div className="grid gap-4 p-5 sm:grid-cols-3">
          <Field label="GitHub">
            <Input type="url" value={f.githubUrl} onChange={set('githubUrl')} placeholder="https://github.com/…" />
          </Field>
          <Field label="LinkedIn">
            <Input type="url" value={f.linkedinUrl} onChange={set('linkedinUrl')} placeholder="https://linkedin.com/in/…" />
          </Field>
          <Field label="Portfolio">
            <Input type="url" value={f.portfolioUrl} onChange={set('portfolioUrl')} placeholder="https://" />
          </Field>
        </div>
      </Card>

      <Card className="flex items-center justify-between gap-4 p-5">
        <div>
          <div className="font-semibold">Visible in talent search</div>
          <p className="text-[13px] text-muted">
            Partner companies can find you once your profile reaches the talent-search threshold. Turn off to appear only to companies you apply to. Your email and phone are never shown in search.
          </p>
        </div>
        <Toggle checked={discoverable} onChange={setDiscoverable} label="Visible in talent search" />
      </Card>

      <div className="sticky bottom-0 -mx-1 flex justify-end gap-2 bg-paper/90 px-1 py-3 backdrop-blur">
        <Button type="button" variant="outline" onClick={() => setF(init())}>
          Reset
        </Button>
        <Button type="submit" loading={busy}>
          Save profile
        </Button>
      </div>
    </form>
  );
}

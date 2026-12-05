'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSignedIn } from '@/features/auth/components/auth-provider';
import { studentProfileApi } from './api';
import type { CollectionKind, CollectionRecord, Preferences, StudentProfileUpdate } from './types';

/**
 * Keyed under ['student-profile', …]. The completion score sits under the profile key, so
 * refreshing profileKeys.profile also refreshes the score. Every write below does that, because
 * each section counts towards the score.
 */
export const profileKeys = {
  all: ['student-profile'] as const,
  profile: ['student-profile', 'profile'] as const,
  completion: ['student-profile', 'profile', 'completion'] as const,
  collection: (kind: CollectionKind) => ['student-profile', 'collection', kind] as const,
  skills: ['student-profile', 'skills'] as const,
  resumes: ['student-profile', 'resumes'] as const,
  parsedResume: (resumeId: string) => ['student-profile', 'resumes', resumeId, 'parsed'] as const,
  preferences: ['student-profile', 'preferences'] as const,
};

/** Refreshes `key` and the profile (with its completion score). */
function useRefresh(key?: readonly unknown[]) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      key && queryClient.invalidateQueries({ queryKey: key }),
      queryClient.invalidateQueries({ queryKey: profileKeys.profile }),
    ]);
}

/* ── Profile and score ── */

/** GET /students/me/profile. Pass enabled=false for anyone who is not a student (user menu). */
export function useStudentProfile(enabled = true) {
  const signedIn = useSignedIn();
  return useQuery({ queryKey: profileKeys.profile, queryFn: () => studentProfileApi.profile(), enabled: signedIn && enabled });
}

/** GET /students/me/profile/completion */
export function useProfileCompletion() {
  return useQuery({ queryKey: profileKeys.completion, queryFn: () => studentProfileApi.completion(), enabled: useSignedIn() });
}

/** PATCH /students/me/profile with If-Match. */
export function useUpdateProfile() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ body, etag }: { body: StudentProfileUpdate; etag: string | null }) => studentProfileApi.updateProfile(body, etag),
    onSuccess: refresh,
  });
}

/* ── Education, experience, projects, certifications ── */

export function useCollection<T extends CollectionRecord>(kind: CollectionKind) {
  return useQuery({ queryKey: profileKeys.collection(kind), queryFn: () => studentProfileApi.collection<T>(kind), enabled: useSignedIn() });
}

export type RecordAction = { type: 'add'; body: Record<string, unknown> } | { type: 'edit'; id: string; body: Record<string, unknown> } | { type: 'delete'; id: string };

export function useCollectionAction(kind: CollectionKind) {
  const refresh = useRefresh(profileKeys.collection(kind));
  return useMutation({
    mutationFn: (action: RecordAction) => {
      switch (action.type) {
        case 'add':
          return studentProfileApi.addRecord(kind, action.body);
        case 'edit':
          return studentProfileApi.updateRecord(kind, action.id, action.body);
        case 'delete':
          return studentProfileApi.deleteRecord(kind, action.id);
      }
    },
    onSuccess: refresh,
  });
}

/* ── Skills ── */

export function useMySkills() {
  return useQuery({ queryKey: profileKeys.skills, queryFn: () => studentProfileApi.skills(), enabled: useSignedIn() });
}

/** PUT /students/me/skills with If-Match: replaces the whole list. */
export function useSaveSkills() {
  const refresh = useRefresh(profileKeys.skills);
  return useMutation({
    mutationFn: ({ skillIds, etag }: { skillIds: string[]; etag: string | null }) => studentProfileApi.saveSkills(skillIds, etag),
    onSuccess: refresh,
  });
}

/* ── Resumes ── */

/** GET /students/me/resumes. The apply dialog passes enabled=open so it loads only when shown. */
export function useResumes(enabled = true) {
  const signedIn = useSignedIn();
  return useQuery({ queryKey: profileKeys.resumes, queryFn: () => studentProfileApi.resumes(), enabled: signedIn && enabled });
}

/** POST /students/me/resumes for a file that has finished uploading. */
export function useAddResume() {
  const refresh = useRefresh(profileKeys.resumes);
  return useMutation({ mutationFn: (body: { fileId: string; label?: string }) => studentProfileApi.addResume(body), onSuccess: refresh });
}

export function useMakeResumeCurrent() {
  const refresh = useRefresh(profileKeys.resumes);
  return useMutation({ mutationFn: (resumeId: string) => studentProfileApi.makeResumeCurrent(resumeId), onSuccess: refresh });
}

/** DELETE /students/me/resumes/{id}. RESUME_IN_USE lists the open applications using it. */
export function useDeleteResume() {
  const refresh = useRefresh(profileKeys.resumes);
  return useMutation({ mutationFn: (resumeId: string) => studentProfileApi.deleteResume(resumeId), onSuccess: refresh });
}

/** GET …/resumes/{id}/parsed. 404 while resume parsing is switched off, so no retries. */
export function useParsedResume(resumeId: string) {
  return useQuery({
    queryKey: profileKeys.parsedResume(resumeId),
    queryFn: () => studentProfileApi.parsedResume(resumeId),
    enabled: useSignedIn(),
    retry: false,
  });
}

/* ── Preferences ── */

export function usePreferences() {
  return useQuery({ queryKey: profileKeys.preferences, queryFn: () => studentProfileApi.preferences(), enabled: useSignedIn() });
}

/** PUT /students/me/preferences with If-Match. Not part of the score. */
export function useSavePreferences() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ body, etag }: { body: Preferences; etag: string | null }) => studentProfileApi.savePreferences(body, etag),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: profileKeys.preferences }),
  });
}

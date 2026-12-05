import type { FilePurpose } from '../types';

/** PRD §8.7 limits, checked before upload so the user hears about it straight away. */
export const FILE_RULES: Record<FilePurpose, { accept: string; maxBytes: number; label: string }> = {
  RESUME: {
    accept: '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    maxBytes: 10 * 1024 * 1024,
    label: 'PDF or DOCX, up to 10 MB',
  },
  PROFILE_PHOTO: { accept: 'image/jpeg,image/png,image/webp', maxBytes: 2 * 1024 * 1024, label: 'JPEG, PNG or WEBP, up to 2 MB' },
  COMPANY_LOGO: { accept: 'image/jpeg,image/png,image/webp,image/svg+xml', maxBytes: 2 * 1024 * 1024, label: 'JPEG, PNG, WEBP or SVG, up to 2 MB' },
  ALLOWLIST_CSV: { accept: '.csv,text/csv', maxBytes: 5 * 1024 * 1024, label: 'CSV, up to 5 MB' },
};

/** Whether a browser can display this file itself (matches the API's inline types). */
export const isViewable = (filename: string) => /\.(pdf|jpe?g|png|webp)$/i.test(filename);

export function contentTypeOf(file: File): string {
  if (file.type) return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase();
  return (
    { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', csv: 'text/csv' }[ext ?? ''] ??
    'application/octet-stream'
  );
}

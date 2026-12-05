import type { PlatformRole } from '../../common/context/request-context';
import type { filePurpose } from '../../db/schema';

export type FilePurpose = (typeof filePurpose.enumValues)[number];

const MB = 1024 * 1024;
export const PDF = 'application/pdf';
export const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const JPEG = 'image/jpeg';
export const PNG = 'image/png';
export const WEBP = 'image/webp';
export const SVG = 'image/svg+xml';
export const CSV = 'text/csv';

/** PRD §8.7: allowed types, size cap, and who may upload each purpose. */
export const FILE_RULES: Record<FilePurpose, { types: string[]; maxBytes: number; uploaders: PlatformRole[] }> = {
  RESUME: { types: [PDF, DOCX], maxBytes: 10 * MB, uploaders: ['STUDENT'] },
  PROFILE_PHOTO: { types: [JPEG, PNG, WEBP], maxBytes: 2 * MB, uploaders: ['STUDENT', 'COMPANY_USER'] },
  COMPANY_LOGO: { types: [JPEG, PNG, WEBP, SVG], maxBytes: 2 * MB, uploaders: ['COMPANY_USER', 'PORTAL_HR', 'MASTER_ADMIN'] },
  ALLOWLIST_CSV: { types: [CSV], maxBytes: 5 * MB, uploaders: ['PORTAL_HR', 'MASTER_ADMIN'] },
};

const startsWith = (b: Buffer, bytes: number[], offset = 0) => bytes.every((v, i) => b[offset + i] === v);

/**
 * The file's real type from its first bytes (magic numbers), never from the name or the
 * client's Content-Type. Returns null when it matches nothing we accept.
 */
export function detectContentType(b: Buffer): string | null {
  if (startsWith(b, [0x25, 0x50, 0x44, 0x46, 0x2d])) return PDF; // %PDF-
  if (startsWith(b, [0xff, 0xd8, 0xff])) return JPEG;
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return PNG;
  if (startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8)) return WEBP; // RIFF....WEBP
  if (startsWith(b, [0x50, 0x4b, 0x03, 0x04])) {
    // A .docx is a zip whose entries include word/document.xml.
    return b.includes('word/document.xml') || b.includes('word/') ? DOCX : null;
  }
  const text = decodeUtf8(b);
  if (text === null) return null;
  if (/<svg[\s>]/i.test(text.slice(0, 4096))) return SVG;
  return CSV;
}

export function decodeUtf8(b: Buffer): string | null {
  if (b.includes(0)) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b);
  } catch {
    return null;
  }
}

/** PRD §8.7 "SVG (sanitised)": refuse SVGs that can run script when opened. */
export function unsafeSvgReason(text: string): string | null {
  if (/<script[\s>]/i.test(text)) return 'SVG contains a script element';
  if (/\son[a-z]+\s*=/i.test(text)) return 'SVG contains an event handler attribute';
  if (/javascript:/i.test(text)) return 'SVG contains a javascript: URL';
  if (/<foreignObject[\s>]/i.test(text)) return 'SVG contains foreignObject';
  if (/<!ENTITY/i.test(text)) return 'SVG declares entities';
  return null;
}

/** Keeps the name readable but safe for storage keys and Content-Disposition. */
export function sanitizeFilename(name: string): string {
  const cleaned = name
    .normalize('NFKC')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
    .trim();
  return (cleaned || 'file').slice(0, 200);
}

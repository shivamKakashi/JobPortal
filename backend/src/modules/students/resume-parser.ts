import { DOCX, PDF } from '../files/file-rules';

// unpdf ships as ESM only; keep a real dynamic import even though this project compiles to CommonJS.
const esmImport = new Function('specifier', 'return import(specifier)') as (s: string) => Promise<Record<string, unknown>>;

export async function extractText(bytes: Buffer, contentType: string): Promise<string> {
  if (contentType === PDF) {
    const unpdf = (await esmImport('unpdf')) as {
      getDocumentProxy(data: Uint8Array): Promise<unknown>;
      extractText(doc: unknown, opts: { mergePages: true }): Promise<{ text: string }>;
    };
    const doc = await unpdf.getDocumentProxy(new Uint8Array(bytes));
    return (await unpdf.extractText(doc, { mergePages: true })).text;
  }
  if (contentType === DOCX) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mammoth = require('mammoth') as { extractRawText(i: { buffer: Buffer }): Promise<{ value: string }> };
    return (await mammoth.extractRawText({ buffer: bytes })).value;
  }
  return '';
}

const SECTION_HEADINGS: Record<string, RegExp> = {
  EDUCATION: /^\s*(education|academics?|qualifications?)\s*:?\s*$/im,
  EXPERIENCE: /^\s*(experience|work experience|employment|internships?)\s*:?\s*$/im,
  PROJECTS: /^\s*(projects?|academic projects?)\s*:?\s*$/im,
  SKILLS: /^\s*(skills|technical skills|tech stack)\s*:?\s*$/im,
  CERTIFICATIONS: /^\s*(certifications?|courses|licenses)\s*:?\s*$/im,
};

/**
 * PRD §7.6 (P2): fields read from the resume text. Deterministic extraction (no OCR):
 * scanned, image-only PDFs come back with no text.
 */
export function parseResumeText(text: string, catalog: Array<{ skillId: string; name: string; normalizedName: string }>) {
  const clean = text.replace(/\u0000/g, '').trim();
  const lower = ` ${clean.toLowerCase().replace(/\s+/g, ' ')} `;
  const emails = [...new Set(clean.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? [])].slice(0, 5);
  const phones = [...new Set((clean.match(/\+?\d[\d\s()-]{8,16}\d/g) ?? []).map((p) => p.replace(/[^\d+]/g, '')))].filter((p) => p.replace('+', '').length >= 10).slice(0, 5);
  const links = [...new Set(clean.match(/https?:\/\/[^\s)>\]]+|(?:www\.)?(?:github|linkedin)\.com\/[^\s)>\]]+/gi) ?? [])].slice(0, 10);
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const skills = catalog
    .filter((s) => new RegExp(`(^|[^a-z0-9+#.])${escape(s.normalizedName)}($|[^a-z0-9+#])`, 'i').test(lower))
    .map((s) => ({ skillId: s.skillId, name: s.name }));
  const sections = Object.entries(SECTION_HEADINGS)
    .filter(([, re]) => re.test(clean))
    .map(([k]) => k);
  return {
    wordCount: clean ? clean.split(/\s+/).length : 0,
    emails,
    phones,
    links,
    skills,
    sections,
    textPreview: clean.slice(0, 2000),
  };
}

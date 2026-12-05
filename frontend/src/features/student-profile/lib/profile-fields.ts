import { formatDate, label } from '@/lib/utils/format';

/** One input in the add/edit record dialog. */
export type FieldDef =
  | { name: string; label: string; type: 'text' | 'url' | 'date'; required?: boolean; half?: boolean; placeholder?: string; max?: number }
  | { name: string; label: string; type: 'textarea'; required?: boolean; max?: number; placeholder?: string }
  | { name: string; label: string; type: 'select'; options: { value: string; label: string }[]; required?: boolean; half?: boolean }
  | { name: string; label: string; type: 'checkbox'; description?: string }
  | { name: string; label: string; type: 'tags'; placeholder?: string };

/** "Jun 2022 – Present" */
export const dateRange = (start: string | null, end: string | null, current?: boolean) =>
  `${formatDate(start, { month: 'short', year: 'numeric' })} – ${current || !end ? 'Present' : formatDate(end, { month: 'short', year: 'numeric' })}`;

export const EDUCATION_FIELDS: FieldDef[] = [
  { name: 'institution', label: 'Institution', type: 'text', required: true, max: 200 },
  { name: 'degree', label: 'Degree', type: 'text', half: true, placeholder: 'B.Tech', max: 150 },
  { name: 'fieldOfStudy', label: 'Field of study', type: 'text', half: true, placeholder: 'Computer Science', max: 150 },
  { name: 'startDate', label: 'Start date', type: 'date', required: true, half: true },
  { name: 'endDate', label: 'End date (or expected)', type: 'date', half: true },
  { name: 'grade', label: 'Grade / CGPA', type: 'text', half: true, max: 50 },
  { name: 'description', label: 'Description', type: 'textarea', max: 2000 },
];

export const EXPERIENCE_FIELDS: FieldDef[] = [
  { name: 'title', label: 'Title', type: 'text', required: true, half: true, max: 150 },
  { name: 'companyName', label: 'Company', type: 'text', required: true, half: true, max: 200 },
  {
    name: 'type',
    label: 'Type',
    type: 'select',
    required: true,
    half: true,
    options: ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'FREELANCE', 'INTERNSHIP', 'APPRENTICESHIP'].map((v) => ({ value: v, label: label(v) })),
  },
  { name: 'location', label: 'Location', type: 'text', half: true, max: 200 },
  { name: 'startDate', label: 'Start date', type: 'date', required: true, half: true },
  { name: 'endDate', label: 'End date', type: 'date', half: true },
  { name: 'isCurrent', label: 'I currently work here', type: 'checkbox', description: 'Leave the end date empty.' },
  { name: 'description', label: 'What did you do?', type: 'textarea', max: 3000 },
];

export const PROJECT_FIELDS: FieldDef[] = [
  { name: 'title', label: 'Project title', type: 'text', required: true, max: 200 },
  { name: 'description', label: 'Description', type: 'textarea', max: 3000, placeholder: 'What it does, your role, the result.' },
  { name: 'technologies', label: 'Technologies', type: 'tags', placeholder: 'React, Node.js…' },
  { name: 'url', label: 'Live link', type: 'url', half: true },
  { name: 'repoUrl', label: 'Repository', type: 'url', half: true },
  { name: 'startDate', label: 'Start date', type: 'date', half: true },
  { name: 'endDate', label: 'End date', type: 'date', half: true },
];

export const CERTIFICATION_FIELDS: FieldDef[] = [
  { name: 'name', label: 'Certification', type: 'text', required: true, max: 200 },
  { name: 'issuer', label: 'Issued by', type: 'text', half: true, max: 200 },
  { name: 'credentialId', label: 'Credential ID', type: 'text', half: true, max: 200 },
  { name: 'issueDate', label: 'Issue date', type: 'date', half: true },
  { name: 'expiryDate', label: 'Expiry date', type: 'date', half: true },
  { name: 'credentialUrl', label: 'Credential URL', type: 'url' },
];

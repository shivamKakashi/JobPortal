import { env } from '../../config/env';

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

/** Frontend routes that consume emailed tokens. Keep in sync with the Next.js app. */
export const FRONTEND_PATHS = {
  studentRegistration: '/register/complete',
  emailVerification: '/verify-email',
  accountActivation: '/activate',
  passwordReset: '/reset-password',
  forgotPassword: '/forgot-password',
  companyRegistration: '/company/register',
  hrInvitation: '/hr/invite',
} as const;

export function frontendLink(path: string, token?: string): string {
  const url = new URL(path, env().FRONTEND_BASE_URL);
  if (token) url.searchParams.set('token', token);
  return url.toString();
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function layout(title: string, paragraphs: string[], action?: { label: string; url: string }): RenderedEmail {
  const text = [...paragraphs, ...(action ? [`${action.label}: ${action.url}`] : []), '', '— HiLabs Careers'].join('\n\n');
  const html = `<!doctype html><html><body style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1a1a1a;max-width:560px;margin:0 auto;padding:24px">
<h2 style="font-weight:600">${escapeHtml(title)}</h2>
${paragraphs.map((p) => `<p style="line-height:1.5">${escapeHtml(p)}</p>`).join('\n')}
${
  action
    ? `<p><a href="${escapeHtml(action.url)}" style="display:inline-block;background:#1f5eff;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">${escapeHtml(action.label)}</a></p>
<p style="font-size:12px;color:#666">If the button does not work, open this link: ${escapeHtml(action.url)}</p>`
    : ''
}
<p style="font-size:12px;color:#666">— HiLabs Careers</p></body></html>`;
  return { subject: title, text, html };
}

type Payload = Record<string, unknown>;
const s = (p: Payload, k: string) => String(p[k] ?? '');

export const TEMPLATES: Record<string, (p: Payload) => RenderedEmail> = {
  student_registration: (p) =>
    layout(
      'Finish setting up your HiLabs Careers account',
      ['You asked to join HiLabs Careers. This link is valid for 24 hours and works once.'],
      { label: 'Set your password', url: frontendLink(FRONTEND_PATHS.studentRegistration, s(p, 'token')) },
    ),
  student_already_registered: () =>
    layout(
      'You already have a HiLabs Careers account',
      ['Someone (hopefully you) tried to sign up with this email, but an account already exists.', 'If you forgot your password, reset it below. If this was not you, you can ignore this email.'],
      { label: 'Reset password', url: frontendLink(FRONTEND_PATHS.forgotPassword) },
    ),
  email_verification: (p) =>
    layout('Verify your email', [`Hi ${s(p, 'name')}, please confirm this is your email address. The link is valid for 24 hours.`], {
      label: 'Verify email',
      url: frontendLink(FRONTEND_PATHS.emailVerification, s(p, 'token')),
    }),
  account_activation: (p) =>
    layout(
      'Activate your HiLabs Careers account',
      [
        `Hi ${s(p, 'name')}, an account has been created for you${p.companyName ? ` at ${s(p, 'companyName')}` : ''}.`,
        'Set a password to activate it. The link is valid for 24 hours.',
      ],
      { label: 'Activate account', url: frontendLink(FRONTEND_PATHS.accountActivation, s(p, 'token')) },
    ),
  password_reset: (p) =>
    layout(
      'Reset your password',
      ['We received a request to reset your password. The link is valid for 15 minutes and works once.', 'If you did not ask for this, ignore this email; your password stays the same.'],
      { label: 'Reset password', url: frontendLink(FRONTEND_PATHS.passwordReset, s(p, 'token')) },
    ),
  password_changed: () =>
    layout('Your password was changed', [
      'The password for your HiLabs Careers account was just changed and your other sessions were signed out.',
      'If this was not you, reset your password immediately and contact HiLabs.',
    ]),
  new_device_login: (p) =>
    layout('New sign-in to your account', [
      `Your account was signed in from a new device: ${s(p, 'device') || 'unknown device'} (IP ${s(p, 'ip')}).`,
      'If this was not you, change your password and sign out of all sessions.',
    ]),
  sessions_revoked: () =>
    layout('All sessions signed out', ['Every session on your HiLabs Careers account was signed out.', 'If you did not do this, reset your password.']),
  refresh_token_reused: (p) =>
    layout('Suspicious sign-in activity', [
      `A stale session token was reused (IP ${s(p, 'ip')}). As a precaution, that session was signed out.`,
      'If you did not expect this, change your password.',
    ]),
  company_registration_invitation: (p) =>
    layout(
      'Register your company on HiLabs Careers',
      [
        `HiLabs has invited ${s(p, 'companyName') || 'your company'} to hire HiLabs learners on HiLabs Careers.`,
        `Use this private link to register. It is valid until ${s(p, 'expiresAt')} and works once.`,
      ],
      { label: 'Register company', url: frontendLink(FRONTEND_PATHS.companyRegistration, s(p, 'token')) },
    ),
  hr_invitation: (p) =>
    layout(
      `Join ${s(p, 'companyName')} on HiLabs Careers`,
      [
        `${s(p, 'inviterName') || 'Your company admin'} invited you to recruit for ${s(p, 'companyName')} on HiLabs Careers.`,
        `The link is valid until ${s(p, 'expiresAt')} and works once.`,
      ],
      { label: 'Accept invitation', url: frontendLink(FRONTEND_PATHS.hrInvitation, s(p, 'token')) },
    ),
  /** Generic in-app notification mirrored to email (PRD §5.4). */
  notification: (p) =>
    layout(s(p, 'title'), [s(p, 'body')], p.link ? { label: 'Open HiLabs Careers', url: frontendLink(s(p, 'link')) } : undefined),
};

export type EmailTemplate = keyof typeof TEMPLATES;

export function renderEmail(template: string, payload: Payload): RenderedEmail {
  const fn = TEMPLATES[template];
  if (!fn) throw new Error(`Unknown email template: ${template}`);
  return fn(payload);
}

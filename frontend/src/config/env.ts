/**
 * Every environment variable the app reads, in one place.
 * Only NEXT_PUBLIC_ values reach the browser; this app has no server-only secrets.
 */
export const env = {
  /** e.g. https://api.careers.example.com/api/v1. Local: http://localhost:4000/api/v1 */
  apiBaseUrl: (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1').replace(/\/$/, ''),
  /** Address behind the sidebar's "Contact HiLabs" link. If it is unset, the link is hidden. */
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? '',
} as const;

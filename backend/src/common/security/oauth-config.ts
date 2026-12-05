import { env } from '../../config/env';

/** OAuth access and refresh tokens for MCP connectors. The prefixes tell them apart from JWTs and API tokens. */
export const OAUTH_ACCESS_PREFIX = 'hlc_oat_';
export const OAUTH_REFRESH_PREFIX = 'hlc_ort_';

export const SCOPE_READ = 'mcp:read';
export const SCOPE_WRITE = 'mcp:write';
export const SCOPES_SUPPORTED = [SCOPE_READ, SCOPE_WRITE];

/**
 * Public addresses of this API's OAuth server. The API is its own authorization server, so the
 * issuer is the API origin (API_PUBLIC_URL) and the protected resource is the MCP endpoint.
 */
export function oauthUrls() {
  const cfg = env();
  const issuer = (cfg.API_PUBLIC_URL ?? `http://localhost:${cfg.PORT}`).replace(/\/+$/, '');
  return {
    issuer,
    resource: `${issuer}/api/v1/mcp`,
    resourceMetadata: `${issuer}/.well-known/oauth-protected-resource/api/v1/mcp`,
    authorizationEndpoint: `${issuer}/api/v1/oauth/authorize`,
    tokenEndpoint: `${issuer}/api/v1/oauth/token`,
    registrationEndpoint: `${issuer}/api/v1/oauth/register`,
    consentPage: `${cfg.FRONTEND_BASE_URL.replace(/\/+$/, '')}/oauth/consent`,
  };
}

/** Compares resource URIs the way RFC 8707 clients send them: case-insensitive scheme and host, no trailing slash. */
export function sameResource(a: string, b: string): boolean {
  const norm = (v: string) => {
    try {
      const u = new URL(v);
      return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, '')}`.toLowerCase();
    } catch {
      return null;
    }
  };
  const x = norm(a);
  return x !== null && x === norm(b);
}

/** The WWW-Authenticate challenge that points AI apps at our OAuth metadata (RFC 9728 §5.1). */
export function bearerChallenge(error?: 'invalid_token'): string {
  const { resourceMetadata } = oauthUrls();
  const parts = [`resource_metadata="${resourceMetadata}"`, `scope="${SCOPES_SUPPORTED.join(' ')}"`];
  if (error) parts.unshift(`error="${error}"`);
  return `Bearer ${parts.join(', ')}`;
}

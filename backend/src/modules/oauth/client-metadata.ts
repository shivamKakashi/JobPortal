import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { request } from 'node:https';
import { isIP, type LookupFunction } from 'node:net';

const MAX_BYTES = 5 * 1024;
const TIMEOUT_MS = 5_000;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export interface ClientMetadata {
  name: string;
  clientUri: string | null;
  redirectUris: string[];
}

export class ClientMetadataError extends Error {}

/** True for addresses an outbound fetch must never reach: private, loopback, link-local and similar. */
export function isNonPublicAddress(address: string): boolean {
  const v = isIP(address);
  if (v === 4) {
    const [a, b] = address.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  if (v === 6) {
    const x = address.toLowerCase();
    if (x === '::' || x === '::1') return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(x);
    if (mapped) return isNonPublicAddress(mapped[1]);
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(x);
  }
  return true;
}

/** DNS lookup that refuses non-public answers, so the check covers the address actually connected to. */
const publicOnlyLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 0);
    const list = addresses as LookupAddress[];
    const bad = list.find((a) => isNonPublicAddress(a.address));
    if (!list.length || bad) return callback(new ClientMetadataError(`${hostname} resolves to a non-public address`), '', 0);
    if ((options as { all?: boolean }).all) return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, list);
    callback(null, list[0].address, list[0].family);
  });
};

/** A client_id that is an HTTPS URL with a path is a Client ID Metadata Document (MCP spec, CIMD draft §3). */
export function isMetadataDocumentUrl(clientId: string): boolean {
  try {
    const u = new URL(clientId);
    return u.protocol === 'https:' && u.pathname !== '/' && !u.hash && !u.username && !u.password;
  } catch {
    return false;
  }
}

/** Redirect URIs must be HTTPS, or HTTP on a loopback host for native apps (RFC 8252). No fragments. */
export function isAllowedRedirectUri(uri: string): boolean {
  try {
    const u = new URL(uri);
    if (u.hash || uri.length > 2000) return false;
    return u.protocol === 'https:' || (u.protocol === 'http:' && LOOPBACK_HOSTS.has(u.hostname));
  } catch {
    return false;
  }
}

/**
 * Exact match, except loopback redirects, which match on any port: native apps such as Claude
 * Code listen on a port chosen per session (RFC 8252 §7.3).
 */
export function redirectUriMatches(registered: string, presented: string): boolean {
  if (registered === presented) return true;
  try {
    const r = new URL(registered);
    const p = new URL(presented);
    return (
      r.protocol === 'http:' &&
      p.protocol === 'http:' &&
      LOOPBACK_HOSTS.has(r.hostname) &&
      r.hostname === p.hostname &&
      r.pathname === p.pathname &&
      r.search === p.search
    );
  } catch {
    return false;
  }
}

/**
 * Fetches and validates a Client ID Metadata Document. HTTPS only, no redirects, public addresses
 * only, 5 KB and 5 s limits.
 */
export function fetchClientMetadata(url: string): Promise<ClientMetadata> {
  return new Promise((resolve, reject) => {
    const host = new URL(url).hostname;
    if (isIP(host.replace(/^\[|\]$/g, '')) && isNonPublicAddress(host.replace(/^\[|\]$/g, ''))) {
      return reject(new ClientMetadataError('Client metadata URL points at a non-public address'));
    }
    const req = request(url, { method: 'GET', lookup: publicOnlyLookup, headers: { accept: 'application/json' }, timeout: TIMEOUT_MS }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new ClientMetadataError(`Client metadata URL answered ${res.statusCode}`));
      }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (c: Buffer) => {
        size += c.length;
        if (size > MAX_BYTES) {
          req.destroy(new ClientMetadataError('Client metadata document is larger than 5 KB'));
          return;
        }
        chunks.push(c);
      });
      res.on('end', () => {
        try {
          resolve(parseClientMetadata(url, Buffer.concat(chunks).toString('utf8')));
        } catch (err) {
          reject(err);
        }
      });
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new ClientMetadataError('Client metadata URL timed out')));
    req.on('error', (err) => reject(err instanceof ClientMetadataError ? err : new ClientMetadataError(`Could not fetch client metadata: ${err.message}`)));
    req.end();
  });
}

function parseClientMetadata(url: string, body: string): ClientMetadata {
  let doc: Record<string, unknown>;
  try {
    doc = JSON.parse(body) as Record<string, unknown>;
  } catch {
    throw new ClientMetadataError('Client metadata document is not valid JSON');
  }
  if (doc.client_id !== url) throw new ClientMetadataError('client_id in the metadata document does not match its URL');
  const uris = doc.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || !uris.every((u) => typeof u === 'string' && isAllowedRedirectUri(u))) {
    throw new ClientMetadataError('Client metadata document needs valid redirect_uris');
  }
  const auth = doc.token_endpoint_auth_method;
  if (auth !== undefined && auth !== 'none') throw new ClientMetadataError('Only public clients (token_endpoint_auth_method "none") are supported');
  const name = typeof doc.client_name === 'string' && doc.client_name.trim() ? doc.client_name.trim().slice(0, 100) : new URL(url).hostname;
  const clientUri = typeof doc.client_uri === 'string' && /^https:\/\//.test(doc.client_uri) ? doc.client_uri : null;
  return { name, clientUri, redirectUris: uris as string[] };
}

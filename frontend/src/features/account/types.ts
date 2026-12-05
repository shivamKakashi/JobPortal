export interface SessionInfo {
  sessionId: string;
  device: string | null;
  ip: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  current: boolean;
}

/** A personal access token for MCP clients. The secret itself is returned once, on creation. */
export interface ApiToken {
  tokenId: string;
  name: string;
  tokenPrefix: string;
  allowWrites: boolean;
  lastUsedAt: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface NewApiToken {
  name: string;
  allowWrites: boolean;
  expiresInDays: number;
}

/** An AI app the user connected through OAuth sign-in. */
export interface ConnectedApp {
  grantId: string;
  appName: string;
  allowWrites: boolean;
  lastUsedAt: string | null;
  createdAt: string;
}

/** What the consent screen shows about a pending OAuth request. */
export interface OAuthRequestInfo {
  requestId: string;
  client: { name: string; clientUri: string | null; verified: boolean; identifier: string | null };
  redirectHost: string;
  loopbackOnly: boolean;
  canRequestWrites: boolean;
  expiresAt: string;
}

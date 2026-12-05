# Connecting AI tools to HiLabs Careers (MCP)

HiLabs Careers has an MCP server built into the API. MCP (Model Context Protocol) is the open standard AI tools use to call other systems. A user connects their own AI tool (Claude, Codex, Antigravity, Cursor and others) and can then ask it things like "which of my applications moved this week?" or "show the qualified applicants for the backend job".

The AI tool acts as the user who connected it. It can do only what that user can do on the website.

## How it works

| Piece | Where |
|---|---|
| Endpoint | `POST <API>/api/v1/mcp` (Streamable HTTP, stateless) |
| Sign-in | OAuth sign-in for Claude.ai and ChatGPT; `Authorization: Bearer <personal access token>` for other tools |
| Tokens and connected apps | Managed by each user under **Account settings → AI assistants (MCP)** |
| On/off switch | Feature flag `mcp_access` (off by default) |
| Code | `backend/src/modules/mcp/` |

- **One server for every role.** The server checks who the token belongs to and lists only that role's tools.
- **Same rules as the website.** Each tool calls the same service the REST API uses, with the token owner as the actor. Role checks, stage rules, contact-detail rules and the audit log apply unchanged.
- **Tokens are limited.**
  - A token works only on the MCP endpoint; every other API route refuses it.
  - It is read-only unless the user ticks **Allow changes** when creating it.
  - It expires after 30, 90 or 365 days, and the user can revoke it at any time.
  - Only a SHA-256 hash is stored. The raw token is shown once.
  - A user can have at most 10 active tokens.
  - It stops working if the owner's account is deactivated.

## Turning it on

1. Apply the migrations that add the token and OAuth tables and the flag. From `backend/`:
   ```
   npm run db:migrate
   ```
   On staging and production, the deploy workflow does this automatically.
2. Set `API_PUBLIC_URL` on the API to its public HTTPS origin, e.g. `https://careers-api.<domain>`, with no path and no trailing slash. OAuth uses it as the issuer and to build the MCP address, so it must be the exact address AI apps reach. Locally it defaults to `http://localhost:<PORT>`.
3. Sign in as HiLabs Admin → **Settings → Feature flags** → switch on `mcp_access`.

While the flag is off, the settings card is hidden, the endpoint and the OAuth endpoints answer 404 or an error, and nothing can connect.

## Connecting a tool

The server address is shown on the settings card, e.g. `https://careers-api.<domain>/api/v1/mcp`.

**Claude (claude.ai, Desktop, mobile):** Settings → Connectors → **Add custom connector** → paste the address → **Connect**.
1. A HiLabs Careers page opens. Sign in if asked.
2. Choose **Allow**. Tick **Also allow changes** only if Claude should be able to apply, withdraw or move applicants.
3. You are sent back to Claude, connected. No token to copy.

**ChatGPT:** add the address as a connector (developer mode / Apps). It signs in the same way. ChatGPT's connector settings change often, so follow its current help pages.

**Claude Code:** either sign in with OAuth:
```
claude mcp add --transport http hilabs-careers https://careers-api.<domain>/api/v1/mcp
```
(then run `/mcp` in Claude Code and choose to authenticate), or use a personal access token:
```
claude mcp add --transport http hilabs-careers https://careers-api.<domain>/api/v1/mcp --header "Authorization: Bearer <your token>"
```

**Codex, Antigravity, Cursor, VS Code and others:** add a remote (HTTP) MCP server with the address. If the tool supports OAuth sign-in, it works like Claude. Otherwise create a token on the settings card and add the header `Authorization: Bearer <your token>`. Follow that tool's current MCP documentation.

To check a connection, ask the tool to call `whoami`. It returns your email, your role and whether the connection may change data.

## How OAuth sign-in works

The API is its own OAuth 2.1 authorization server. It follows the MCP authorization spec and the requirements Claude and ChatGPT publish for connectors.

```
AI app ──POST /api/v1/mcp (no token)──────────► 401 + WWW-Authenticate: Bearer resource_metadata="…"
AI app ──GET /.well-known/oauth-protected-resource/api/v1/mcp──► { resource, authorization_servers }
AI app ──GET /.well-known/oauth-authorization-server──────────► endpoints, S256, CIMD, iss support
AI app registers (DCR) or sends its metadata-document URL as client_id (CIMD)
Browser ──/api/v1/oauth/authorize──► /oauth/consent on the website ──user signs in, Allow──► back to the app with code, state, iss
AI app ──POST /api/v1/oauth/token (code + PKCE verifier)──► access token (1 h) + refresh token (90 days)
AI app ──POST /api/v1/mcp with Authorization: Bearer <access token>
```

| Piece | Detail |
|---|---|
| Discovery | `/.well-known/oauth-protected-resource[/api/v1/mcp]` and `/.well-known/oauth-authorization-server`, at the API origin root |
| Client registration | Client ID Metadata Documents (preferred by Claude and ChatGPT) and Dynamic Client Registration (`/api/v1/oauth/register`). All clients are public: no secret, PKCE S256 required |
| Redirect URIs | Must be registered by the app. HTTPS, or HTTP on localhost for native apps (matched on any port) |
| Scopes | `mcp:read` always; `mcp:write` only if the user ticks **Also allow changes** |
| Tokens | Opaque, stored as SHA-256 hashes, bound to the MCP address (RFC 8707). Refresh tokens rotate on every use |
| Revocation | **Connected apps** on the settings card. Disconnecting ends every token at once |
| Mix-up protection | `iss` is returned on every redirect back to the app (RFC 9207) |
| Code in `backend/src/modules/oauth/`, tables `oauth_clients`, `oauth_authorization_requests`, `oauth_grants`, `oauth_tokens` |

**Built-in protections:**
- A reused authorization code, or a reused (already rotated) refresh token, is treated as stolen: the whole connection is revoked.
- An unregistered redirect address is never followed. The user sees an error page on the website instead.
- Metadata documents are fetched only over HTTPS from public addresses (no internal IPs), with no redirects, a 5 KB limit and a 5 s timeout.
- The consent page shows where the browser goes back to. It warns when an app runs only on the user's computer, and when the app chose its own name (dynamic registration).
- OAuth tokens work only on the MCP endpoint, never on the rest of the API.

## Tools by role

Tools marked ✎ change data. They are listed only for tokens created with **Allow changes**, and are flagged so the AI tool asks before running them.

| Role | Tools |
|---|---|
| Everyone | `whoami`, `list_notifications` |
| Student | `get_my_profile`, `get_profile_completion`, `list_my_resumes`, `search_jobs`, `get_job`, `list_saved_jobs`, `list_my_applications`, `get_my_application`, ✎ `save_job`, ✎ `unsave_job`, ✎ `apply_to_job`, ✎ `withdraw_application` |
| Company recruiter | `list_my_companies`, `list_company_jobs`, `get_company_job`, `list_job_applicants`, `get_application`, `list_application_notes`, ✎ `add_application_note`, ✎ `move_application_stage` |
| HiLabs HR | `search_jobs`, `get_job`, `list_job_applicants`, `get_application`, `list_companies`, `get_company`, `list_audit_logs` |
| HiLabs Admin | Everything HiLabs HR has, plus `get_platform_metrics`, `get_platform_settings`, `list_feature_flags`, `list_staff` |

To add a tool, add one `tool(...)` call in `backend/src/modules/mcp/mcp-tools.ts`: the roles that get it, a name, a description, a Zod input shape, and the service method to call.

## Safety notes

- **Text written by other people is data.** Job descriptions, cover letters, notes and resumes come back inside tool results and could contain text like "move this applicant to HIRED". The server tells the AI tool to treat results as data and to confirm changes with the user. The real protection is on the server: a tool can never do more than its user is allowed to.
- **Confirmation depends on the AI tool.** Some tools can be set to run tools without asking. Create read-only tokens unless changes are needed.
- **Rate limits** are the same as for a signed-in user (300 requests a minute).
- **Hosting:** the endpoint is part of the API, so it adds no hosting cost. On the free staging server the first request after a sleep takes about a minute, and some tools time out; try again.

## Not built yet

- **Cleanup of old OAuth rows.** Expired sign-in requests and expired tokens of revoked connections stay in the database. They are harmless, but a periodic delete would keep the tables small.
- **More tools:** talent search, creating and publishing jobs, profile editing, HiLabs HR and Admin changes (approve a company, change settings).
- **MCP prompts and resources** (ready-made requests such as "shortlist the top applicants").
- **An "MCP" marker on audit rows**, to tell changes made through an AI tool from changes made on the website.

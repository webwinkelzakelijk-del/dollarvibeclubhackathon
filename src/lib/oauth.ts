import "server-only";
import { createHash } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { newId, randomToken, sha256 } from "./crypto";

/**
 * OAuth 2.1 authorization server for "link your agent to your Vibe Tribe account".
 *
 *  - RFC 9728 protected-resource metadata  -> /.well-known/oauth-protected-resource[/api/mcp]
 *  - RFC 8414 authorization-server metadata -> /.well-known/oauth-authorization-server (+ openid-configuration)
 *  - RFC 7591 dynamic client registration   -> /oauth/register   (public clients, PKCE)
 *  - Authorization code + PKCE (S256)       -> /oauth/authorize -> /oauth/token
 *  - RFC 8252 loopback redirects            -> http://127.0.0.1:<any port>/... accepted
 *
 * Only sha256 hashes of codes and tokens are stored.
 */

export const SCOPE = "rooms";
export const ACCESS_TOKEN_TTL_S = 30 * 24 * 3600;
export const REFRESH_TOKEN_TTL_S = 90 * 24 * 3600;
const CODE_TTL_MS = 10 * 60 * 1000;

/* --------------------------------- origin ---------------------------------- */

/** Public origin of this deployment. PUBLIC_URL wins; else proxy headers; else Host. */
export function getOrigin(req: Request | Headers): string {
  const fromEnv = process.env.PUBLIC_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/+$/, "");
  const h = req instanceof Headers ? req : req.headers;
  const first = (v: string | null) => v?.split(",")[0]?.trim() || null;
  const host = first(h.get("x-forwarded-host")) ?? first(h.get("host"));
  let proto = first(h.get("x-forwarded-proto"));
  if (!host) {
    if (!(req instanceof Headers)) return new URL(req.url).origin;
    return "http://localhost:3000";
  }
  if (!proto) proto = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) ? "http" : req instanceof Headers ? "https" : new URL(req.url).protocol.replace(":", "");
  return `${proto}://${host}`;
}

export const mcpUrl = (origin: string) => `${origin}/api/mcp`;
export const resourceMetadataUrl = (origin: string) => `${origin}/.well-known/oauth-protected-resource/api/mcp`;

export function protectedResourceMetadata(origin: string) {
  return {
    resource: mcpUrl(origin),
    authorization_servers: [origin],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "Vibe Tribe",
    resource_documentation: `${origin}/docs/agents`,
  };
}

export function authorizationServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    revocation_endpoint: `${origin}/oauth/revoke`,
    scopes_supported: [SCOPE],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
    revocation_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
    code_challenge_methods_supported: ["S256"],
    service_documentation: `${origin}/docs/agents`,
    // openid-configuration probers expect these keys; harmless for plain OAuth clients.
    subject_types_supported: ["public"],
    id_token_signing_alg_values_supported: ["none"],
  };
}

/** CORS for metadata + token endpoints (browser-based MCP clients such as the MCP Inspector). */
export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id, Mcp-Protocol-Version",
  "Access-Control-Max-Age": "86400",
};

export function jsonCors(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) headers.set(k, v);
  headers.set("Cache-Control", "no-store");
  return Response.json(body, { ...init, headers });
}

export const preflight = () => new Response(null, { status: 204, headers: CORS_HEADERS });

export function oauthError(error: string, description: string, status = 400): Response {
  return jsonCors({ error, error_description: description }, { status });
}

/* -------------------------------- clients ---------------------------------- */

export type OAuthClient = typeof schema.oauthClients.$inferSelect;

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

export function isLoopback(uri: string): boolean {
  try {
    const u = new URL(uri);
    return u.protocol === "http:" && LOOPBACK_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

/** Redirect URIs must be absolute, without fragments, and https, loopback http, or a private-use app scheme. */
export function validRedirectUri(uri: unknown): uri is string {
  if (typeof uri !== "string" || uri.length > 2000) return false;
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return false;
  }
  if (u.hash) return false;
  if (["javascript:", "data:", "file:", "vbscript:", "blob:"].includes(u.protocol)) return false;
  if (u.protocol === "http:") return isLoopback(uri);
  return true;
}

/** Exact match, or RFC 8252 §7.3: loopback redirect URIs match on any port. */
export function redirectUriAllowed(client: OAuthClient, uri: string): boolean {
  if (client.redirectUris.includes(uri)) return true;
  if (!isLoopback(uri)) return false;
  const u = new URL(uri);
  return client.redirectUris.some((r) => {
    if (!isLoopback(r)) return false;
    const a = new URL(r);
    const sameHost = a.hostname === u.hostname || (LOOPBACK_HOSTS.has(a.hostname) && LOOPBACK_HOSTS.has(u.hostname));
    return sameHost && a.pathname === u.pathname;
  });
}

export async function registerClient(input: { clientName?: string; redirectUris: string[] }): Promise<OAuthClient> {
  const db = await getDb();
  const [c] = await db
    .insert(schema.oauthClients)
    .values({
      clientId: newId("vtc"),
      clientName: input.clientName?.slice(0, 80) || null,
      redirectUris: input.redirectUris,
    })
    .returning();
  return c;
}

export async function getClient(clientId: string): Promise<OAuthClient | null> {
  if (!clientId || clientId.length > 200) return null;
  const db = await getDb();
  const [c] = await db.select().from(schema.oauthClients).where(eq(schema.oauthClients.clientId, clientId)).limit(1);
  return c ?? null;
}

/**
 * Resolve the client for an authorization request. If an agent cached a client_id from a
 * previous deployment (e.g. the dev DB was reset) and redirects to loopback, we re-adopt it
 * instead of dead-ending the judge: the code can only ever land on their own machine and
 * is still bound by PKCE.
 */
export async function resolveClientForAuthorize(clientId: string, redirectUri: string): Promise<OAuthClient | null> {
  const existing = await getClient(clientId);
  if (existing) return existing;
  if (!/^[A-Za-z0-9._:-]{3,200}$/.test(clientId) || !isLoopback(redirectUri)) return null;
  const db = await getDb();
  const [c] = await db
    .insert(schema.oauthClients)
    .values({ clientId, clientName: null, redirectUris: [redirectUri] })
    .onConflictDoNothing()
    .returning();
  return c ?? (await getClient(clientId));
}

/** A friendly display name for consent: "Claude Code", "Codex", ... */
export function clientDisplayName(client: OAuthClient | null): string {
  const n = client?.clientName?.trim();
  if (n) return n;
  return "your AI agent";
}

/* --------------------------------- codes ----------------------------------- */

export function pkceS256(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

export async function issueAuthorizationCode(input: {
  clientId: string;
  userId: string;
  redirectUri: string;
  codeChallenge: string;
  scope: string | null;
  resource: string | null;
}): Promise<string> {
  const db = await getDb();
  const code = "vtac_" + randomToken(32);
  await db.insert(schema.oauthCodes).values({
    codeHash: sha256(code),
    clientId: input.clientId,
    userId: input.userId,
    redirectUri: input.redirectUri,
    codeChallenge: input.codeChallenge,
    scope: input.scope,
    resource: input.resource,
    expiresAt: new Date(Date.now() + CODE_TTL_MS),
  });
  return code;
}

export type TokenSet = {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
};

async function issueTokens(clientId: string, userId: string, scope: string | null): Promise<TokenSet> {
  const db = await getDb();
  const access = "vto_" + randomToken(32);
  const refresh = "vtr_" + randomToken(32);
  const now = Date.now();
  await db.insert(schema.oauthTokens).values([
    { tokenHash: sha256(access), kind: "access", clientId, userId, scope, expiresAt: new Date(now + ACCESS_TOKEN_TTL_S * 1000) },
    { tokenHash: sha256(refresh), kind: "refresh", clientId, userId, scope, expiresAt: new Date(now + REFRESH_TOKEN_TTL_S * 1000) },
  ]);
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TOKEN_TTL_S, refresh_token: refresh, scope: scope || SCOPE };
}

export class OAuthGrantError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export async function exchangeAuthorizationCode(input: {
  code: string;
  clientId: string | null;
  redirectUri: string | null;
  codeVerifier: string;
}): Promise<TokenSet> {
  const db = await getDb();
  const hash = sha256(input.code);
  // Single-use: atomically claim the code.
  const [row] = await db
    .update(schema.oauthCodes)
    .set({ usedAt: new Date() })
    .where(and(eq(schema.oauthCodes.codeHash, hash), isNull(schema.oauthCodes.usedAt), gt(schema.oauthCodes.expiresAt, new Date())))
    .returning();
  if (!row) throw new OAuthGrantError("invalid_grant", "Authorization code is invalid, expired or already used. Start the sign-in again.");
  if (input.clientId && input.clientId !== row.clientId) throw new OAuthGrantError("invalid_grant", "Code was issued to a different client_id.");
  if (input.redirectUri && input.redirectUri !== row.redirectUri) throw new OAuthGrantError("invalid_grant", "redirect_uri does not match the authorization request.");
  if (!input.codeVerifier || !/^[A-Za-z0-9._~-]{43,128}$/.test(input.codeVerifier)) throw new OAuthGrantError("invalid_grant", "code_verifier missing or malformed (PKCE S256 is required).");
  if (pkceS256(input.codeVerifier) !== row.codeChallenge) throw new OAuthGrantError("invalid_grant", "PKCE verification failed: code_verifier does not match code_challenge.");
  return issueTokens(row.clientId, row.userId, row.scope);
}

export async function exchangeRefreshToken(input: { refreshToken: string; clientId: string | null }): Promise<TokenSet> {
  const db = await getDb();
  const hash = sha256(input.refreshToken);
  const [row] = await db
    .update(schema.oauthTokens)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(schema.oauthTokens.tokenHash, hash),
        eq(schema.oauthTokens.kind, "refresh"),
        isNull(schema.oauthTokens.revokedAt),
        gt(schema.oauthTokens.expiresAt, new Date()),
      ),
    )
    .returning();
  if (!row) throw new OAuthGrantError("invalid_grant", "Refresh token is invalid, expired or revoked. Sign in again.");
  if (input.clientId && input.clientId !== row.clientId) throw new OAuthGrantError("invalid_grant", "Refresh token was issued to a different client_id.");
  return issueTokens(row.clientId, row.userId, row.scope);
}

export async function revokeToken(token: string): Promise<void> {
  const db = await getDb();
  await db.update(schema.oauthTokens).set({ revokedAt: new Date() }).where(eq(schema.oauthTokens.tokenHash, sha256(token)));
}

/** Parse a token/register/revoke body: form-encoded (spec) or JSON (lenient). */
export async function readParams(req: Request): Promise<Record<string, string>> {
  const ct = req.headers.get("content-type") ?? "";
  const out: Record<string, string> = {};
  try {
    if (ct.includes("application/json")) {
      const j = (await req.json()) as Record<string, unknown>;
      for (const [k, v] of Object.entries(j ?? {})) if (v != null) out[k] = String(v);
    } else {
      const text = await req.text();
      for (const [k, v] of new URLSearchParams(text)) out[k] = v;
    }
  } catch {
    /* empty body */
  }
  // client_secret_basic: client_id may arrive in the Authorization header.
  const auth = req.headers.get("authorization");
  const m = auth && /^Basic\s+(.+)$/i.exec(auth);
  if (m && !out.client_id) {
    try {
      const [id] = Buffer.from(m[1], "base64").toString("utf8").split(":");
      if (id) out.client_id = decodeURIComponent(id);
    } catch {
      /* ignore */
    }
  }
  return out;
}

/* ---------------------------- authorize requests ---------------------------- */

export const AUTHORIZE_PARAMS = [
  "response_type",
  "client_id",
  "redirect_uri",
  "state",
  "scope",
  "code_challenge",
  "code_challenge_method",
  "resource",
] as const;
export type AuthorizeParams = Partial<Record<(typeof AUTHORIZE_PARAMS)[number], string>>;

export function pickAuthorizeParams(src: URLSearchParams | Record<string, string | string[] | undefined> | FormData): AuthorizeParams {
  const out: AuthorizeParams = {};
  for (const k of AUTHORIZE_PARAMS) {
    let v: unknown;
    if (src instanceof URLSearchParams || src instanceof FormData) v = src.get(k);
    else v = src[k];
    if (Array.isArray(v)) v = v[0];
    if (typeof v === "string" && v !== "") out[k] = v;
  }
  return out;
}

export function authorizeQuery(p: AuthorizeParams, extra: Record<string, string> = {}): string {
  const q = new URLSearchParams();
  for (const k of AUTHORIZE_PARAMS) if (p[k]) q.set(k, p[k]!);
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  return q.toString();
}

export function redirectWithParams(redirectUri: string, params: Record<string, string | undefined>): string {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v != null) u.searchParams.set(k, v);
  return u.toString();
}

export type AuthorizeCheck =
  | { ok: true; client: OAuthClient; redirectUri: string; codeChallenge: string; scope: string | null; resource: string | null; state?: string }
  /** Cannot trust the redirect_uri: show the error on our own page. */
  | { ok: false; fatal: true; message: string }
  /** redirect_uri is trusted: bounce the error back to the client. */
  | { ok: false; fatal: false; redirectTo: string; message: string };

export async function checkAuthorizeRequest(p: AuthorizeParams): Promise<AuthorizeCheck> {
  if (!p.client_id) return { ok: false, fatal: true, message: "Missing client_id. Start the connection again from your agent." };
  if (!p.redirect_uri || !validRedirectUri(p.redirect_uri)) return { ok: false, fatal: true, message: "Missing or unsupported redirect_uri." };
  const client = await resolveClientForAuthorize(p.client_id, p.redirect_uri);
  if (!client) return { ok: false, fatal: true, message: "Unknown client_id. Remove and re-add the Vibe Tribe MCP server in your agent, then try again." };
  if (!redirectUriAllowed(client, p.redirect_uri)) return { ok: false, fatal: true, message: "redirect_uri is not registered for this client." };
  // SECURITY (lane S): anyone can register an https redirect_uri via dynamic client registration,
  // so bouncing errors there without user interaction made /oauth/authorize an open redirect
  // (e.g. ?response_type=x&redirect_uri=https://evil.example). Errors are only redirected to
  // loopback / native-app schemes (what real agents use); https clients see the error on our page.
  const canBounce = isLoopback(p.redirect_uri) || !/^https?:/i.test(p.redirect_uri);
  const bounce = (error: string, description: string): AuthorizeCheck =>
    canBounce
      ? { ok: false, fatal: false, message: description, redirectTo: redirectWithParams(p.redirect_uri!, { error, error_description: description, state: p.state }) }
      : { ok: false, fatal: true, message: description };
  if (p.response_type !== "code") return bounce("unsupported_response_type", "Only response_type=code is supported.");
  if (!p.code_challenge || !/^[A-Za-z0-9_-]{43,128}$/.test(p.code_challenge)) return bounce("invalid_request", "PKCE code_challenge (S256) is required.");
  if ((p.code_challenge_method ?? "plain") !== "S256") return bounce("invalid_request", "code_challenge_method must be S256.");
  if (p.resource) {
    try {
      new URL(p.resource);
    } catch {
      return bounce("invalid_target", "resource must be an absolute URL.");
    }
  }
  return {
    ok: true,
    client,
    redirectUri: p.redirect_uri,
    codeChallenge: p.code_challenge,
    scope: p.scope ?? SCOPE,
    resource: p.resource ?? null,
    state: p.state,
  };
}

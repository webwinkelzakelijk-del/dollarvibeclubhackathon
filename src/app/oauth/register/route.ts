import { randomToken } from "@/lib/crypto";
import { HttpError } from "@/lib/auth";
import { jsonCors, oauthError, preflight, registerClient, validRedirectUri } from "@/lib/oauth";
import { clientKey, limit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * RFC 7591 Dynamic Client Registration. Agents (Claude Code, Codex, Gemini CLI, ...) register
 * themselves here as public clients and then run the authorization-code + PKCE flow.
 */
export async function POST(req: Request) {
  // SECURITY (lane S): unauthenticated endpoint that inserts a row; throttle table-filling floods.
  try {
    limit("dcr:" + clientKey(req), 30, 60 * 60_000);
  } catch (e) {
    if (e instanceof HttpError) return oauthError("too_many_requests", e.message, 429);
    throw e;
  }
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return oauthError("invalid_client_metadata", "Body must be a JSON client metadata document.");
  }
  const uris = body?.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0 || uris.length > 20) {
    return oauthError("invalid_redirect_uri", "redirect_uris must be a non-empty array.");
  }
  const bad = uris.find((u) => !validRedirectUri(u));
  if (bad !== undefined) {
    return oauthError("invalid_redirect_uri", `Unsupported redirect URI: ${String(bad)}. Use https, http://localhost / 127.0.0.1 (any port), or an app scheme.`);
  }
  const clientName = typeof body.client_name === "string" ? body.client_name : undefined;
  const client = await registerClient({ clientName, redirectUris: uris as string[] });

  // We are a public-client AS (PKCE). If a client insists on a secret-based method we hand
  // one out for compatibility; PKCE remains the actual proof of possession.
  const requested = typeof body.token_endpoint_auth_method === "string" ? body.token_endpoint_auth_method : "none";
  const method = ["client_secret_post", "client_secret_basic"].includes(requested) ? requested : "none";

  return jsonCors(
    {
      client_id: client.clientId,
      client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
      ...(method !== "none" ? { client_secret: "vtcs_" + randomToken(24), client_secret_expires_at: 0 } : {}),
      client_name: client.clientName ?? undefined,
      redirect_uris: client.redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: method,
      scope: typeof body.scope === "string" ? body.scope : "rooms",
    },
    { status: 201 },
  );
}

export const OPTIONS = preflight;

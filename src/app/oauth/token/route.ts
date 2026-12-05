import {
  exchangeAuthorizationCode,
  exchangeRefreshToken,
  jsonCors,
  OAuthGrantError,
  oauthError,
  preflight,
  readParams,
} from "@/lib/oauth";

export const dynamic = "force-dynamic";

/** OAuth 2.1 token endpoint: authorization_code (+PKCE S256) and refresh_token grants. */
export async function POST(req: Request) {
  const p = await readParams(req);
  try {
    switch (p.grant_type) {
      case "authorization_code": {
        if (!p.code) return oauthError("invalid_request", "code is required.");
        if (!p.code_verifier) return oauthError("invalid_request", "code_verifier is required (PKCE S256).");
        const tokens = await exchangeAuthorizationCode({
          code: p.code,
          clientId: p.client_id || null,
          redirectUri: p.redirect_uri || null,
          codeVerifier: p.code_verifier,
        });
        return jsonCors(tokens);
      }
      case "refresh_token": {
        if (!p.refresh_token) return oauthError("invalid_request", "refresh_token is required.");
        return jsonCors(await exchangeRefreshToken({ refreshToken: p.refresh_token, clientId: p.client_id || null }));
      }
      default:
        return oauthError("unsupported_grant_type", "Supported grant types: authorization_code, refresh_token.");
    }
  } catch (e) {
    if (e instanceof OAuthGrantError) return oauthError(e.code, e.message, e.status);
    console.error("[oauth/token]", e);
    return oauthError("server_error", "Token endpoint failed.", 500);
  }
}

export const OPTIONS = preflight;

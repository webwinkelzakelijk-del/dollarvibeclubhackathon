import "server-only";
import type { User } from "@/db/schema";
import { getUserFromBearer } from "@/lib/auth";
import { CORS_HEADERS, getOrigin, resourceMetadataUrl } from "@/lib/oauth";

/** 401 that tells MCP clients where to start OAuth (RFC 9728 §5.1). */
export function unauthorized(req: Request, hadToken: boolean): Response {
  const origin = getOrigin(req);
  const params = [`resource_metadata="${resourceMetadataUrl(origin)}"`, `scope="rooms"`];
  if (hadToken) params.unshift(`error="invalid_token"`, `error_description="The access token or API key is invalid, expired or revoked"`);
  return Response.json(
    {
      error: hadToken ? "invalid_token" : "unauthorized",
      error_description: hadToken
        ? "The access token or API key is invalid, expired or revoked. Reconnect your agent or create a new API key."
        : `Link your Vibe Tribe account: add this MCP server to your agent and approve the sign-in, or send "Authorization: Bearer vt_live_..." with an API key. Guide: ${origin}/docs/agents`,
    },
    { status: 401, headers: { ...CORS_HEADERS, "WWW-Authenticate": `Bearer ${params.join(", ")}`, "Cache-Control": "no-store" } },
  );
}

export function hasBearer(req: Request): boolean {
  return /^Bearer\s+\S+/i.test(req.headers.get("authorization")?.trim() ?? "");
}

export async function bearerUser(req: Request): Promise<User | null> {
  try {
    return await getUserFromBearer(req);
  } catch (e) {
    console.error("[auth] bearer lookup failed", e);
    return null;
  }
}

import { getOrigin, jsonCors, preflight, protectedResourceMetadata } from "@/lib/oauth";

export const dynamic = "force-dynamic";

/**
 * RFC 9728 protected resource metadata.
 * Served at /.well-known/oauth-protected-resource and /.well-known/oauth-protected-resource/api/mcp
 * (the URL advertised in our 401 WWW-Authenticate header).
 */
export async function GET(req: Request) {
  return jsonCors(protectedResourceMetadata(getOrigin(req)));
}

export const OPTIONS = preflight;

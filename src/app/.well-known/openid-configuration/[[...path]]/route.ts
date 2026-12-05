import { authorizationServerMetadata, getOrigin, jsonCors, preflight } from "@/lib/oauth";

export const dynamic = "force-dynamic";

/** Same document as /.well-known/oauth-authorization-server, for clients that probe OIDC discovery first. */
export async function GET(req: Request) {
  return jsonCors(authorizationServerMetadata(getOrigin(req)));
}

export const OPTIONS = preflight;

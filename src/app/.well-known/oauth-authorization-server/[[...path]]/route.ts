import { authorizationServerMetadata, getOrigin, jsonCors, preflight } from "@/lib/oauth";

export const dynamic = "force-dynamic";

/** RFC 8414 authorization server metadata (also answers path-suffixed probes). */
export async function GET(req: Request) {
  return jsonCors(authorizationServerMetadata(getOrigin(req)));
}

export const OPTIONS = preflight;

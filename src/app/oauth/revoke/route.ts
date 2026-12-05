import { jsonCors, preflight, readParams, revokeToken } from "@/lib/oauth";

export const dynamic = "force-dynamic";

/** RFC 7009 token revocation. Always 200, even for unknown tokens. */
export async function POST(req: Request) {
  const p = await readParams(req);
  if (p.token) await revokeToken(p.token);
  return jsonCors({});
}

export const OPTIONS = preflight;

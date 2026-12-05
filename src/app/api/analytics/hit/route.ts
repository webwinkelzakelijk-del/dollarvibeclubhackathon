import { z } from "zod";
import { errorResponse } from "@/lib/auth";
import { rateLimit, recordHit, requesterKey } from "@/lib/business/server";

export const dynamic = "force-dynamic";

const HitSchema = z.object({
  slug: z.string().min(1).max(80),
  kind: z.enum(["map_view", "enter", "profile_open", "cta_click", "website_click", "share"]),
  clientId: z.string().max(64).regex(/^[A-Za-z0-9_-]+$/).nullish(),
  ref: z
    .string()
    .max(40)
    .transform((s) => s.toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 40) || null)
    .nullish(),
});

/**
 * POST /api/analytics/hit { slug, kind, clientId?, ref? } — public, anonymous, rate-limited.
 * No PII: no IP or user agent is stored; clientId is a random browser id, hashed before storage.
 */
export async function POST(req: Request) {
  try {
    const key = requesterKey(req);
    rateLimit("hit:" + key, 120, 60_000);
    const input = HitSchema.parse(JSON.parse((await req.text()) || "{}"));
    if (input.clientId) rateLimit(`hit:${input.clientId}:${input.slug}:${input.kind}`, 20, 60_000);
    const ok = await recordHit(input);
    return Response.json({ ok }, { status: ok ? 202 : 404 });
  } catch (e) {
    if (e instanceof SyntaxError) return Response.json({ error: "Body must be JSON" }, { status: 400 });
    return errorResponse(e);
  }
}

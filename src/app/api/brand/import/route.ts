import { z } from "zod";
import { errorResponse, getCurrentUser, HttpError } from "@/lib/auth";
import { runBrandImport } from "@/lib/brand-import/service";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const Body = z.object({ url: z.string().min(3).max(2000) });

/**
 * POST /api/brand/import { url } — signed-in members.
 * Fetches the public homepage (SSRF-hardened) and returns a PROPOSED brand kit:
 * { importId, profile (partial), brand, building, kit, suggestions, sources, warnings, confidence }.
 * Nothing is saved to the member's room; the page pre-fills its form with it.
 */
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) throw new HttpError(401, "Sign in to import your brand.");
    const { url } = Body.parse(await req.json().catch(() => ({})));
    const result = await runBrandImport(user, url);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const res = errorResponse(e);
    if (e instanceof HttpError && e.status === 429) res.headers.set("Retry-After", "60");
    return res;
  }
}

import { errorResponse, HttpError, requireAdmin } from "@/lib/auth";
import { getSeason, setSeason } from "@/features/holo/season/server";
import { isSeason, SEASONS } from "@/features/holo/season/types";

export const dynamic = "force-dynamic";

/**
 * F-2 seasons.
 *   GET  (public)             -> { season, seasons }
 *   POST (admin) { season }   -> sets it site-wide; every open world switches live (SSE `site.season`), no reload
 */
export async function GET() {
  try {
    return Response.json({ season: await getSeason(), seasons: SEASONS }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    const body = (await req.json().catch(() => ({}))) as { season?: unknown };
    if (!isSeason(body.season)) throw new HttpError(400, `Send { "season": ${SEASONS.map((s) => `"${s}"`).join(" | ")} }`);
    return Response.json({ season: await setSeason(body.season, admin.username), seasons: SEASONS });
  } catch (e) {
    return errorResponse(e);
  }
}

import { errorResponse } from "@/lib/auth";
import { flagUser, getFlagState, saveFlagDraft } from "@/features/holo/flags/server";

export const dynamic = "force-dynamic";

/**
 * FLAGS — the brand's rooftop flag. Owner only (session cookie or `Authorization: Bearer vt_live_...`).
 *   GET  -> { approved (what visitors see), latest (newest version's flag + status), swatches, brand }
 *   POST { flag: { color, logo?, text?, backing? }, submit?: boolean }
 *        -> a NEW private room-version draft with this flag (admin approval like every room edit);
 *           submit: true sends it straight to the review queue.
 */
export async function GET(req: Request) {
  try {
    return Response.json(await getFlagState(await flagUser(req)), { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const bearer = !!req.headers.get("authorization");
    const user = await flagUser(req);
    const body = (await req.json().catch(() => null)) as { flag?: unknown; submit?: unknown } | null;
    if (!body || typeof body !== "object" || !body.flag) return Response.json({ error: "JSON body { flag: { color, logo?, text?, backing? }, submit? } required" }, { status: 400 });
    return Response.json(await saveFlagDraft(user, body.flag, { submit: body.submit === true, source: bearer ? "api" : "web" }), { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}

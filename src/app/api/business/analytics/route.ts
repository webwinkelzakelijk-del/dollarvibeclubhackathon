import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { loadAnalytics, resolveAnalyticsRoom } from "@/lib/business/server";

export const dynamic = "force-dynamic";

/** GET /api/business/analytics?days=7|30&room=slug — owner (or admin) analytics; seed rooms show DEMO data. */
export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const url = new URL(req.url);
    const days = url.searchParams.get("days") === "30" ? 30 : 7;
    const room = await resolveAnalyticsRoom(user, url.searchParams.get("room"));
    if (!room) throw new HttpError(404, "No room yet");
    return Response.json(await loadAnalytics(room, days));
  } catch (e) {
    return errorResponse(e);
  }
}

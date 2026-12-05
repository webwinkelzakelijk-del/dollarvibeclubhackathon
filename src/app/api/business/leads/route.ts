import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { listLeads, resolveAnalyticsRoom } from "@/lib/business/server";

export const dynamic = "force-dynamic";

/** GET /api/business/leads?room=slug — the owner's lead inbox (admins may open any room; seed rooms show DEMO leads). */
export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const room = await resolveAnalyticsRoom(user, new URL(req.url).searchParams.get("room"));
    if (!room) throw new HttpError(404, "No room yet");
    return Response.json({ room: { slug: room.slug, name: room.name, demo: room.isSeed }, leads: await listLeads(room) });
  } catch (e) {
    return errorResponse(e);
  }
}

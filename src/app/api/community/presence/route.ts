import { errorResponse, HttpError } from "@/lib/auth";
import { broadcast } from "@/lib/events";
import { cleanClientId, readJson } from "@/features/community/server/util";

export const dynamic = "force-dynamic";

/**
 * POST {room, clientId, leaving?} — ephemeral heartbeat for the "N here" counter.
 * Nothing is stored: every client counts the heartbeats it saw in the last ~26 s.
 */
export async function POST(req: Request) {
  try {
    const b = await readJson(req);
    const clientId = cleanClientId(b.clientId);
    if (typeof b.room !== "string" || !b.room || b.room.length > 120 || !clientId) throw new HttpError(400, "room and clientId are required");
    await broadcast("community.presence", { roomSlug: b.room, clientId, leaving: b.leaving === true });
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

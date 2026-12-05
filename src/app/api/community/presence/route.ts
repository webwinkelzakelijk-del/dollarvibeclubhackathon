import { errorResponse, HttpError } from "@/lib/auth";
import { broadcast } from "@/lib/events";
import { clientKey, limit } from "@/lib/rate-limit";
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
    // SECURITY (lane S): unauthenticated fan-out to every viewer; cap per tab and per client.
    const ip = clientKey(req);
    limit(`cpresence:${ip}:${clientId}`, 30, 60_000);
    limit(`cpresence:${ip}`, 600, 60_000);
    await broadcast("community.presence", { roomSlug: b.room, clientId, leaving: b.leaving === true });
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

import { errorResponse, requireUser, HttpError } from "@/lib/auth";
import { broadcast } from "@/lib/events";
import { cleanClientId, readJson } from "@/features/community/server/util";

export const dynamic = "force-dynamic";

/** POST {room, clientId} — ephemeral "is typing" ping (not persisted). */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const b = await readJson(req);
    const clientId = cleanClientId(b.clientId);
    if (typeof b.room !== "string" || b.room.length > 120 || !clientId) throw new HttpError(400, "room and clientId are required");
    await broadcast("community.chat_typing", { roomSlug: b.room, clientId, name: user.displayName });
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

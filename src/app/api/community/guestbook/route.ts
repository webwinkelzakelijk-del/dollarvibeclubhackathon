import { errorResponse, getCurrentUser, HttpError } from "@/lib/auth";
import { listGuestbook, setGuestbookHidden, signGuestbook } from "@/features/community/server/guestbook";
import { cleanClientId, ipHash, liveRoomBySlug, readJson } from "@/features/community/server/util";

export const dynamic = "force-dynamic";

/** GET /api/community/guestbook?room=<slug>  — public (owners/admins also see hidden entries). */
export async function GET(req: Request) {
  try {
    const room = await liveRoomBySlug(new URL(req.url).searchParams.get("room"));
    return Response.json(await listGuestbook(room, await getCurrentUser()));
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST {room, message, name?, clientId}  — members sign with their name; guests give a name. */
export async function POST(req: Request) {
  try {
    const b = await readJson(req);
    const room = await liveRoomBySlug(b.room);
    const entry = await signGuestbook(room, await getCurrentUser(), { name: b.name, message: b.message, clientId: cleanClientId(b.clientId), ipHash: ipHash(req) });
    return Response.json({ entry }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}

/** PATCH {room, id, hidden}  — owner/admin hides or restores an entry. */
export async function PATCH(req: Request) {
  try {
    const b = await readJson(req);
    const room = await liveRoomBySlug(b.room);
    if (typeof b.id !== "string") throw new HttpError(400, "id is required");
    await setGuestbookHidden(room, await getCurrentUser(), b.id, b.hidden !== false);
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

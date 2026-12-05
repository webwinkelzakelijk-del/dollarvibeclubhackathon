import { errorResponse, getCurrentUser, HttpError, requireUser } from "@/lib/auth";
import { deleteChat, listChat, postChat } from "@/features/community/server/chat";
import { cleanClientId, liveRoomBySlug, readJson } from "@/features/community/server/util";

export const dynamic = "force-dynamic";

/** GET ?room=<slug> — last 50 messages (public). */
export async function GET(req: Request) {
  try {
    const room = await liveRoomBySlug(new URL(req.url).searchParams.get("room"));
    return Response.json(await listChat(room, await getCurrentUser()));
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST {room, text, clientId} — signed-in members only. Broadcasts `chat.message`. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const b = await readJson(req);
    const room = await liveRoomBySlug(b.room);
    return Response.json({ message: await postChat(room, user, cleanClientId(b.clientId), b.text) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}

/** DELETE ?room=<slug>&id=<msg> — admin / room owner. */
export async function DELETE(req: Request) {
  try {
    const sp = new URL(req.url).searchParams;
    const room = await liveRoomBySlug(sp.get("room"));
    const id = sp.get("id");
    if (!id) throw new HttpError(400, "id is required");
    await deleteChat(room, await getCurrentUser(), id);
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

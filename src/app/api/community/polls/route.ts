import { errorResponse, getCurrentUser, requireUser } from "@/lib/auth";
import { closeMyPoll, createPoll, getRoomPoll, voterKey } from "@/features/community/server/polls";
import { cleanClientId, liveRoomBySlug, readJson } from "@/features/community/server/util";

export const dynamic = "force-dynamic";

/** GET ?room=<slug>&clientId=<id> — current poll, counts, and my vote. */
export async function GET(req: Request) {
  try {
    const sp = new URL(req.url).searchParams;
    const room = await liveRoomBySlug(sp.get("room"));
    return Response.json(await getRoomPoll(room.id, voterKey(await getCurrentUser(), cleanClientId(sp.get("clientId")))));
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST {question, options[]} — owner creates a poll for their room (admins may pass {room} to target any room).  POST {action:"close"} closes it. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const b = await readJson(req);
    if (b.action === "close") {
      await closeMyPoll(user);
      return Response.json({ ok: true });
    }
    return Response.json(await createPoll(user, b.question, b.options, b.room), { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}

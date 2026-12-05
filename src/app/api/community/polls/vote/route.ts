import { errorResponse, getCurrentUser, HttpError } from "@/lib/auth";
import { vote } from "@/features/community/server/polls";
import { cleanClientId, liveRoomBySlug, readJson } from "@/features/community/server/util";

export const dynamic = "force-dynamic";

/** POST {room, pollId, option, clientId} — one vote per member (or per guest client id). Broadcasts community.poll_vote. */
export async function POST(req: Request) {
  try {
    const b = await readJson(req);
    const room = await liveRoomBySlug(b.room);
    if (typeof b.pollId !== "string") throw new HttpError(400, "pollId is required");
    return Response.json(await vote(room, await getCurrentUser(), cleanClientId(b.clientId), b.pollId, b.option));
  } catch (e) {
    return errorResponse(e);
  }
}

import { errorResponse, requireUser } from "@/lib/auth";
import { donate } from "@/features/community/server/coins";
import { liveRoomBySlug, readJson } from "@/features/community/server/util";

export const dynamic = "force-dynamic";

/** POST {room, amount, note?} — send simulated Vibe coins to a room. Broadcasts `community.donation`. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const b = await readJson(req);
    const room = await liveRoomBySlug(b.room);
    const res = await donate(user, room, b.amount, b.note);
    return Response.json({ ...res, simulated: true }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}

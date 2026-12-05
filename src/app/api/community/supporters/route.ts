import { errorResponse, getCurrentUser } from "@/lib/auth";
import { getSupporters } from "@/features/community/server/coins";
import { liveRoomBySlug } from "@/features/community/server/util";

export const dynamic = "force-dynamic";

/** GET /api/community/supporters?room=<slug> — public supporter wall. */
export async function GET(req: Request) {
  try {
    const room = await liveRoomBySlug(new URL(req.url).searchParams.get("room"));
    return Response.json(await getSupporters(room, await getCurrentUser()));
  } catch (e) {
    return errorResponse(e);
  }
}

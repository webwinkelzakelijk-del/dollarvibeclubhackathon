import { listLiveRooms } from "@/lib/rooms";
import { errorResponse } from "@/lib/auth";
import { getSeason } from "@/features/holo/season/server";

export const dynamic = "force-dynamic";

/** Public: every approved, placed room with its profile and net votes, plus the active site season (F-2). */
export async function GET() {
  try {
    const [rooms, season] = await Promise.all([listLiveRooms(), getSeason()]);
    return Response.json({ rooms, season });
  } catch (e) {
    return errorResponse(e);
  }
}

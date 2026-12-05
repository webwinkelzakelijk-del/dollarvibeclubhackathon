import { listLiveRooms } from "@/lib/rooms";
import { errorResponse } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Public: every approved, placed room with its profile and net votes. */
export async function GET() {
  try {
    return Response.json({ rooms: await listLiveRooms() });
  } catch (e) {
    return errorResponse(e);
  }
}

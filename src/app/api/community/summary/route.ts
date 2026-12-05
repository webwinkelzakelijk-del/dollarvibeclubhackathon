import { errorResponse } from "@/lib/auth";
import { getSummary } from "@/features/community/server/summary";

export const dynamic = "force-dynamic";

/** Public: guestbook counts + coins raised per room, open polls, and the community goal. */
export async function GET() {
  try {
    return Response.json(await getSummary());
  } catch (e) {
    return errorResponse(e);
  }
}

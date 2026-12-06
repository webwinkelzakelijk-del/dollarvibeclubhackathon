import { errorResponse } from "@/lib/auth";
import { feed } from "@/features/holo/life/server";

export const dynamic = "force-dynamic";

/**
 * F-1 city feed backfill (public): the last ticker-worthy world events, launches in the next 24 h and who is
 * inside which building right now. Live updates arrive over the host's one SSE stream (/api/events).
 */
export async function GET() {
  try {
    return Response.json(await feed(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

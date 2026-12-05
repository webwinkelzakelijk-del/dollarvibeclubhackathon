import { errorResponse } from "@/lib/auth";
import { getMatches } from "@/features/discovery/server";

export const dynamic = "force-dynamic";

/** Public: top-3 "neighbours you should meet" for every live room, with intros. Never waits on Claude. */
export async function GET() {
  try {
    return Response.json(await getMatches(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

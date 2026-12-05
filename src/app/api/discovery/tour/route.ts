import { errorResponse } from "@/lib/auth";
import { getTour } from "@/features/discovery/server";

export const dynamic = "force-dynamic";

/** Public: the guided-tour script (a matchmaking chain). Claude-written when ANTHROPIC_API_KEY is set (cached), templated otherwise. */
export async function GET() {
  try {
    return Response.json(await getTour(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

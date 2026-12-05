import { errorResponse, requireAdmin } from "@/lib/auth";
import { createSlot } from "@/features/launches/sponsors";

export const dynamic = "force-dynamic";

/** POST {roomSlug, kind: billboard|district|tour_stop, startsAt, endsAt, headline?}: book a sponsor slot (simulated invoice). */
export async function POST(req: Request) {
  try {
    return Response.json({ slot: await createSlot(await requireAdmin(), await req.json()) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}

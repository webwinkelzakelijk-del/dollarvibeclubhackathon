import { errorResponse, requireUser } from "@/lib/auth";
import { loadDrafts } from "@/components/dashboard/data";

export const dynamic = "force-dynamic";

/** GET /api/drafts — every version of the signed-in member's room, newest first, plus the room. */
export async function GET() {
  try {
    const user = await requireUser();
    return Response.json(await loadDrafts(user));
  } catch (e) {
    return errorResponse(e);
  }
}

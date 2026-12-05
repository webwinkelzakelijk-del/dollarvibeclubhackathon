import { errorResponse, requireAdmin } from "@/lib/auth";
import { openSlots } from "@/lib/rooms";
import { loadOccupied } from "@/components/dashboard/data";

export const dynamic = "force-dynamic";

/** GET /api/admin/slots — open grid cells (best first) and the cells already taken. */
export async function GET() {
  try {
    await requireAdmin();
    const [slots, occupied] = await Promise.all([openSlots(), loadOccupied()]);
    return Response.json({ slots, occupied });
  } catch (e) {
    return errorResponse(e);
  }
}

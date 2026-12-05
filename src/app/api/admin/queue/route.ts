import { errorResponse, requireAdmin } from "@/lib/auth";
import { loadQueue, loadRecentlyReviewed } from "@/components/dashboard/data";

export const dynamic = "force-dynamic";

/** GET /api/admin/queue — submitted versions awaiting review (oldest first) + recently reviewed. */
export async function GET() {
  try {
    await requireAdmin();
    const [queue, recent] = await Promise.all([loadQueue(), loadRecentlyReviewed()]);
    return Response.json({ queue, recent });
  } catch (e) {
    return errorResponse(e);
  }
}

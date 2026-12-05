import { z } from "zod";
import { errorResponse, requireUser } from "@/lib/auth";
import { getRoomByOwner, openSlots } from "@/lib/rooms";
import { getPlanState, getPlotRequest, requestPlot } from "@/lib/business/server";
import { plotTier } from "@/lib/business/plans";
import { loadOccupied } from "@/components/dashboard/data";

export const dynamic = "force-dynamic";

/** GET /api/business/plot — open plots with tiers, the map, and your current request. */
export async function GET() {
  try {
    const user = await requireUser();
    const [slots, occupied, room, plan] = await Promise.all([openSlots(), loadOccupied(), getRoomByOwner(user.id), getPlanState(user.id)]);
    return Response.json({
      plan: plan.plan,
      room: room ? { slug: room.slug, placed: room.gridX != null, gridX: room.gridX, gridY: room.gridY } : null,
      request: room ? await getPlotRequest(room.id) : null,
      slots: slots.map(([x, y]) => ({ x, y, tier: plotTier(x, y) })),
      occupied,
    });
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.object({ slot: z.tuple([z.number().int(), z.number().int()]).nullable() });

/** POST /api/business/plot { slot: [x, y] | null } — Pro/Flagship: request a plot (admin sees it preselected). */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const { slot } = Body.parse(await req.json().catch(() => ({})));
    return Response.json({ request: await requestPlot(user, slot) });
  } catch (e) {
    return errorResponse(e);
  }
}

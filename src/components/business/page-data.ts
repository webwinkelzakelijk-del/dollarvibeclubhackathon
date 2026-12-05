import "server-only";
import type { User } from "@/db/schema";
import { getRoomByOwner, openSlots } from "@/lib/rooms";
import { getPlanState, getPlotRequest } from "@/lib/business/server";
import { plotTier } from "@/lib/business/plans";
import { loadOccupied } from "@/components/dashboard/data";

export async function loadPlotData(user: User) {
  const [slots, occupied, room] = await Promise.all([openSlots(), loadOccupied(), getRoomByOwner(user.id)]);
  const req = room ? await getPlotRequest(room.id) : null;
  return {
    room: room ? { slug: room.slug, placed: room.gridX != null, gridX: room.gridX, gridY: room.gridY } : null,
    request: req ? { x: req.x, y: req.y, size: req.size } : null,
    slots: slots.map(([x, y]) => ({ x, y, tier: plotTier(x, y) })),
    occupied,
  };
}

export { getPlanState };

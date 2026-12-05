import type { LiveRoom } from "@/lib/rooms";
import { roomCanvasToWorld, worldToCell, type Pt } from "@/lib/iso";

/** Tiny geometry helpers shared by the (eager) TileOverlay and the (lazy) engine. No A* here. */
/** Keep a target point comfortably inside its cell's floor diamond. */
export function insideCell(p: Pt, margin = 0.14): Pt {
  const cx = Math.floor(p.x);
  const cy = Math.floor(p.y);
  return { x: Math.min(cx + 1 - margin, Math.max(cx + margin, p.x)), y: Math.min(cy + 1 - margin, Math.max(cy + margin, p.y)) };
}

/** Floor point in front of a room's mainframe, in continuous cell coords. */
export function mainframeSpot(room: LiveRoom): Pt {
  const mf = room.mainframe;
  // Stand on the floor just in front of (below-left of) the screen so the avatar never covers it.
  const w = roomCanvasToWorld(room.x, room.y, mf.x + mf.w / 2 - 46, Math.min(500, mf.y + mf.h + 66));
  const c = worldToCell(w.x, w.y);
  // Clamp into the room's own cell.
  return insideCell({ x: Math.min(room.x + 0.99, Math.max(room.x, c.x)), y: Math.min(room.y + 0.99, Math.max(room.y, c.y)) }, 0.18);
}


import type { LiveRoom } from "@/lib/rooms";
import { PLAZA_CELLS } from "@/lib/room-template";
import { roomCanvasToWorld, worldToCell, type Pt } from "@/lib/iso";

/**
 * Walk grid. Positions are CONTINUOUS cell coordinates: cell (i, j) spans [i, i+1) x [j, j+1),
 * so world position = cellTop(px, py) and the cell under a point is floor(px), floor(py).
 */
export type Grid = { walk: Set<string>; roomAt: Map<string, LiveRoom> };

export const key = (x: number, y: number) => `${x},${y}`;

export function buildGrid(rooms: LiveRoom[]): Grid {
  const walk = new Set<string>();
  const roomAt = new Map<string, LiveRoom>();
  for (const [x, y] of PLAZA_CELLS) walk.add(key(x, y));
  for (const r of rooms) {
    walk.add(key(r.x, r.y));
    roomAt.set(key(r.x, r.y), r);
  }
  return { walk, roomAt };
}

export const isWalkable = (g: Grid, px: number, py: number) => g.walk.has(key(Math.floor(px), Math.floor(py)));

export function isPlaza(x: number, y: number): boolean {
  return PLAZA_CELLS.some(([a, b]) => a === x && b === y);
}

/** Keep a target point comfortably inside its cell's floor diamond. */
export function insideCell(p: Pt, margin = 0.14): Pt {
  const cx = Math.floor(p.x);
  const cy = Math.floor(p.y);
  return { x: Math.min(cx + 1 - margin, Math.max(cx + margin, p.x)), y: Math.min(cy + 1 - margin, Math.max(cy + margin, p.y)) };
}

/** A* over walkable cells (8-connected, no corner cutting). Returns cell list incl. start and goal, or null. */
export function astar(g: Grid, sx: number, sy: number, gx: number, gy: number): Array<[number, number]> | null {
  const start = key(sx, sy);
  const goal = key(gx, gy);
  if (!g.walk.has(goal)) return null;
  if (start === goal) return [[sx, sy]];
  const open = new Map<string, { x: number; y: number; g: number; f: number }>();
  const came = new Map<string, string>();
  const gScore = new Map<string, number>();
  const h = (x: number, y: number) => {
    const dx = Math.abs(x - gx);
    const dy = Math.abs(y - gy);
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  };
  open.set(start, { x: sx, y: sy, g: 0, f: h(sx, sy) });
  gScore.set(start, 0);
  const closed = new Set<string>();
  let guard = 0;
  while (open.size && guard++ < 4000) {
    let curK = "";
    let cur: { x: number; y: number; g: number; f: number } | undefined;
    for (const [k, n] of open) if (!cur || n.f < cur.f) {
      cur = n;
      curK = k;
    }
    if (!cur) break;
    if (curK === goal) {
      const out: Array<[number, number]> = [];
      let k: string | undefined = curK;
      while (k) {
        const [x, y] = k.split(",").map(Number);
        out.unshift([x, y]);
        k = came.get(k);
      }
      return out;
    }
    open.delete(curK);
    closed.add(curK);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        if (!dx && !dy) continue;
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        const nk = key(nx, ny);
        if (!g.walk.has(nk) || closed.has(nk)) continue;
        if (dx && dy && (!g.walk.has(key(cur.x + dx, cur.y)) || !g.walk.has(key(cur.x, cur.y + dy)))) continue;
        const ng = cur.g + (dx && dy ? Math.SQRT2 : 1);
        if (ng < (gScore.get(nk) ?? Infinity)) {
          gScore.set(nk, ng);
          came.set(nk, curK);
          open.set(nk, { x: nx, y: ny, g: ng, f: ng + h(nx, ny) });
        }
      }
  }
  return null;
}

/** Waypoints (continuous coords) from a continuous start to a continuous target. */
export function planPath(g: Grid, from: Pt, to: Pt): Pt[] | null {
  const target = insideCell(to);
  const cells = astar(g, Math.floor(from.x), Math.floor(from.y), Math.floor(target.x), Math.floor(target.y));
  if (!cells) return null;
  const pts: Pt[] = [];
  // Pass through the shared edge midpoint between consecutive cells: smooth and never clips corners.
  for (let i = 1; i < cells.length; i++) {
    const [ax, ay] = cells[i - 1];
    const [bx, by] = cells[i];
    pts.push({ x: (ax + bx) / 2 + 0.5, y: (ay + by) / 2 + 0.5 });
  }
  pts.push(target);
  return pts;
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

/** Seeded PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

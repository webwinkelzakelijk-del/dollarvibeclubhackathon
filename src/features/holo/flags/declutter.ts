/**
 * FLAGS — "a flag never blocks anything". Pure screen-space geometry (CSS px rects), no three.js.
 *
 * Each camera settle the layer projects, for every flag, a few candidate placements (roof corners, preferring the
 * back corner on the downwind side; a shorter pole as a fallback) to a screen box that covers the pole and the
 * cloth at its maximum swing, and keeps the first candidate that touches no obstacle: rooftop signs, name labels,
 * billboard screens and flags already placed. No free candidate: fade to 25 % when the overlap is small, else hide.
 */
export type Rect = { x0: number; y0: number; x1: number; y1: number };
export type ObstacleKind = "sign" | "label" | "billboard" | "flag";
/** depth: distance along the camera's view direction (signs only: an opaque plate IN FRONT of a flag paints over
 *  it, so a flag entirely behind a sign does not block it) */
export type Obstacle = { kind: ObstacleKind; slug: string; r: Rect; depth?: number };
export type Cand = { r: Rect; depth: number } | null;

export const emptyRect = (): Rect => ({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
export const rectArea = (r: Rect) => Math.max(0, r.x1 - r.x0) * Math.max(0, r.y1 - r.y0);
export function overlapArea(a: Rect, b: Rect): number {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return w > 0 && h > 0 ? w * h : 0;
}
export function grow(r: Rect, px: number): Rect {
  return { x0: r.x0 - px, y0: r.y0 - px, x1: r.x1 + px, y1: r.y1 + px };
}

/** sum of overlap of r with every obstacle (except the ones `skip` accepts) */
export function overlapWith(r: Rect, obs: readonly Obstacle[], skip?: (o: Obstacle) => boolean): { area: number; kinds: ObstacleKind[] } {
  let area = 0;
  const kinds: ObstacleKind[] = [];
  for (const o of obs) {
    if (skip?.(o)) continue;
    const a = overlapArea(r, o.r);
    if (a > 0) {
      area += a;
      if (!kinds.includes(o.kind)) kinds.push(o.kind);
    }
  }
  return { area, kinds };
}

export type Decision = { candidate: number; alpha: number; overlap: number; kinds: ObstacleKind[] };

/**
 * Pick the first free candidate (rects already in preference order). None free: the least-overlapping one, faded to
 * 0.25 when the overlap is under `fadeMax` of the flag box, hidden otherwise.
 */
export const behindSign = (c: { depth: number }) => (o: Obstacle) => o.kind === "sign" && o.depth !== undefined && c.depth > o.depth + 1;

export function decide(cands: readonly Cand[], obs: readonly Obstacle[], fadeMax = 0.22): Decision {
  let best = -1, bestA = Infinity, bestK: ObstacleKind[] = [];
  for (let i = 0; i < cands.length; i++) {
    const c = cands[i];
    if (!c) continue;
    const r = c.r;
    const { area, kinds } = overlapWith(r, obs, behindSign(c));
    if (area <= 0) return { candidate: i, alpha: 1, overlap: 0, kinds: [] };
    const rel = area / Math.max(1, rectArea(r));
    if (rel < bestA) {
      bestA = rel;
      best = i;
      bestK = kinds;
    }
  }
  if (best < 0) return { candidate: 0, alpha: 0, overlap: 0, kinds: [] };
  return { candidate: best, alpha: bestA < fadeMax ? 0.25 : 0, overlap: bestA, kinds: bestK };
}

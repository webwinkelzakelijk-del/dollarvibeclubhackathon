import { FLOOR, PALETTE, ROOM_CANVAS } from "@/lib/room-template";

/** Inset (px, along the floor) that should stay free of props so neighbouring rooms line up. */
export const EDGE_CLEARANCE = 16;

type P = { x: number; y: number };
const lerp = (a: P, b: P, t: number): P => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const r = (n: number) => Math.round(n * 100) / 100;

/** Floor point for (u, v) in [0,1]^2: u runs top->right, v runs top->left. */
export function floorPoint(u: number, v: number): P {
  const { top, right, left } = FLOOR;
  return { x: top.x + (right.x - top.x) * u + (left.x - top.x) * v, y: top.y + (right.y - top.y) * u + (left.y - top.y) * v };
}

/** Diamond inset toward its centre by `px` canvas pixels (measured horizontally). */
export function insetDiamond(px: number): string {
  const c = { x: 256, y: 384 };
  const s = 1 - px / 256;
  return [FLOOR.top, FLOOR.right, FLOOR.bottom, FLOOR.left].map((p) => `${r(c.x + (p.x - c.x) * s)},${r(c.y + (p.y - c.y) * s)}`).join(" ");
}

/**
 * The empty footprint template: transparent 512x512, floor diamond + faint guides.
 * Deliberately text-free so agents can draw straight on top of it (and resvg needs no fonts).
 */
export function templateSvg(opts: { divisions?: number } = {}): string {
  const n = opts.divisions ?? 8;
  const { width, height } = ROOM_CANVAS;
  const { top, right, bottom, left } = FLOOR;
  const grid: string[] = [];
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const a1 = floorPoint(t, 0), a2 = floorPoint(t, 1);
    const b1 = floorPoint(0, t), b2 = floorPoint(1, t);
    grid.push(`M${r(a1.x)} ${r(a1.y)}L${r(a2.x)} ${r(a2.y)}`, `M${r(b1.x)} ${r(b1.y)}L${r(b2.x)} ${r(b2.y)}`);
  }
  // Keep every guide clear of the 4 corner pixels so a PNG drawn on top still passes validation.
  const verticals = [left, top, right].map((p) => `M${Math.min(Math.max(p.x, 1), width - 1)} ${p.y}V12`).join("");
  const mid = lerp(top, bottom, 0.5);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <title>Vibe Tribe room template — 512x512, 2:1 floor diamond, transparent background</title>
  <path d="${verticals}" fill="none" stroke="${PALETTE.shadows}" stroke-width="1.5" stroke-dasharray="6 6" opacity=".55"/>
  <polygon points="${top.x},${top.y} ${right.x},${right.y} ${bottom.x},${bottom.y} ${left.x},${left.y}" fill="${PALETTE.outline}" fill-opacity=".06"/>
  <path d="${grid.join("")}" fill="none" stroke="${PALETTE.outline}" stroke-width="1" opacity=".18"/>
  <polygon points="${insetDiamond(EDGE_CLEARANCE)}" fill="none" stroke="${PALETTE.signs}" stroke-width="1.5" stroke-dasharray="5 5" opacity=".5"/>
  <polygon points="${top.x},${top.y} ${right.x},${right.y - 1} ${bottom.x},${bottom.y - 1.5} ${left.x},${left.y - 1}" fill="none" stroke="${PALETTE.outline}" stroke-width="2.5" stroke-linejoin="round" opacity=".9"/>
  <path d="M${mid.x - 6} ${mid.y}h12M${mid.x} ${mid.y - 6}v12" stroke="${PALETTE.outline}" stroke-width="1.5" opacity=".45"/>
  ${[top, right, bottom, left].map((p) => `<circle cx="${Math.min(Math.max(p.x, 4), width - 4)}" cy="${Math.min(p.y, height - 4)}" r="4" fill="${PALETTE.signs}"/>`).join("")}
</svg>`;
}

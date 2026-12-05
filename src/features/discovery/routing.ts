/**
 * Walkway routing on the iso grid. PURE.
 * Walkways run along cell EDGES: lattice vertex (i, j) is the top corner of cell (i, j),
 * i.e. world point cellTop(i, j). The plaza's centre vertex (1,1) is blocked so routes go AROUND
 * the Tribe Center instead of through it. Dijkstra with a turn penalty gives clean, street-like lines.
 */
import { cellTop, type Pt } from "@/lib/iso";

type V = [number, number];
const DIRS: V[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const BLOCKED = new Set(["1,1"]);

export type Route = { points: Pt[]; d: string; length: number; mid: Pt; midAngle: number };

export function routeBetween(a: { x: number; y: number }, b: { x: number; y: number }, bounds: { minX: number; maxX: number; minY: number; maxY: number }): Route | null {
  const corners = (c: { x: number; y: number }): V[] => [
    [c.x, c.y],
    [c.x + 1, c.y],
    [c.x, c.y + 1],
    [c.x + 1, c.y + 1],
  ];
  const starts = corners(a).filter(([i, j]) => !BLOCKED.has(`${i},${j}`));
  const goals = new Set(corners(b).map(([i, j]) => `${i},${j}`));
  const inB = (i: number, j: number) => i >= bounds.minX - 1 && i <= bounds.maxX + 2 && j >= bounds.minY - 1 && j <= bounds.maxY + 2;

  // state = vertex + incoming direction (4 = none)
  const key = (i: number, j: number, d: number) => `${i},${j},${d}`;
  const dist = new Map<string, number>();
  const prev = new Map<string, string>();
  const open: [number, number, number, number][] = []; // cost, i, j, dir
  for (const [i, j] of starts) {
    dist.set(key(i, j, 4), 0);
    open.push([0, i, j, 4]);
  }
  let found: string | null = null;
  while (open.length) {
    // small graphs: a linear min-extract is plenty
    let bi = 0;
    for (let k = 1; k < open.length; k++) if (open[k][0] < open[bi][0]) bi = k;
    const [c, i, j, d] = open.splice(bi, 1)[0];
    const sk = key(i, j, d);
    if (c > (dist.get(sk) ?? Infinity)) continue;
    if (goals.has(`${i},${j}`)) {
      found = sk;
      break;
    }
    DIRS.forEach(([di, dj], nd) => {
      const ni = i + di;
      const nj = j + dj;
      if (!inB(ni, nj) || BLOCKED.has(`${ni},${nj}`)) return;
      const nc = c + 1 + (d !== 4 && d !== nd ? 0.45 : 0);
      const nk = key(ni, nj, nd);
      if (nc < (dist.get(nk) ?? Infinity)) {
        dist.set(nk, nc);
        prev.set(nk, sk);
        open.push([nc, ni, nj, nd]);
      }
    });
  }
  if (!found) return null;
  const verts: V[] = [];
  for (let k: string | undefined = found; k; k = prev.get(k)) {
    const [i, j] = k.split(",").map(Number);
    verts.push([i, j]);
  }
  verts.reverse();
  // collapse collinear points
  const pts: V[] = [];
  for (const v of verts) {
    if (pts.length >= 2) {
      const [p1, p2] = [pts[pts.length - 2], pts[pts.length - 1]];
      if ((p2[0] - p1[0]) * (v[1] - p2[1]) === (p2[1] - p1[1]) * (v[0] - p2[0])) pts[pts.length - 1] = v;
      else pts.push(v);
    } else pts.push(v);
  }
  const points = pts.map(([i, j]) => cellTop(i, j));
  if (points.length === 1) points.push({ ...points[0] });
  let length = 0;
  const segs: number[] = [];
  for (let k = 1; k < points.length; k++) {
    const s = Math.hypot(points[k].x - points[k - 1].x, points[k].y - points[k - 1].y);
    segs.push(s);
    length += s;
  }
  // midpoint along the path (for labels)
  let mid = points[0];
  let midAngle = 0;
  let acc = 0;
  for (let k = 1; k < points.length; k++) {
    if (acc + segs[k - 1] >= length / 2) {
      const t = segs[k - 1] ? (length / 2 - acc) / segs[k - 1] : 0;
      mid = { x: points[k - 1].x + (points[k].x - points[k - 1].x) * t, y: points[k - 1].y + (points[k].y - points[k - 1].y) * t };
      midAngle = Math.atan2(points[k].y - points[k - 1].y, points[k].x - points[k - 1].x);
      break;
    }
    acc += segs[k - 1];
  }
  const d = points.map((p, k) => `${k ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  return { points, d, length, mid, midAngle };
}

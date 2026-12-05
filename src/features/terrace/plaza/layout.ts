/**
 * T-5 — TRIBE CENTER layout (pure data, no three.js). The mesh builder (index.ts) and the checks
 * (check.ts: pair overlaps + store / ad occlusion toward the default camera) read the same numbers.
 *
 * Local frame: origin at the plaza centre on the dais top, +z = toward the default camera (world +X+Z
 * diagonal), +x = screen right (world +X−Z). The plaza square is a diamond in this frame: |x| + |z| ≤ D.
 * 1 unit = 5 m. Everything stays low toward the back corner so the ground-floor stores stay visible.
 */
export type PlazaBounds = { x0: number; x1: number; z0: number; z1: number };
export type V3 = { x: number; y: number; z: number };
/** oriented box: centre, half sizes, yaw (= three.js rotation.y) */
export type Obb = { name: string; c: V3; h: V3; yaw: number };

export const S2 = Math.SQRT1_2;
/** dais top (T-1's plaza floor level) */
export const DAIS_Y = 0.1;

export function plazaFrame(b: PlazaBounds) {
  const cx = (b.x0 + b.x1) / 2;
  const cz = (b.z0 + b.z1) / 2;
  const half = Math.min(b.x1 - b.x0, b.z1 - b.z0) / 2;
  return { cx, cz, half, D: half * Math.SQRT2 };
}
export const toWorld = (f: { cx: number; cz: number }, x: number, z: number) => ({ x: f.cx + (x + z) * S2, z: f.cz + (z - x) * S2 });

const deg = Math.PI / 180;
/** The layout, derived from the plaza half size (default plaza: half 1.9, D 2.69). */
export function plazaSpec(b: PlazaBounds) {
  const f = plazaFrame(b);
  const k = f.half / 1.9; // everything scales with the plaza
  const Y = DAIS_Y;
  return {
    f,
    k,
    rotunda: { r: 1.86 * k, ring: [1.83 * k, 1.89 * k] as const },
    fountain: { curb: [0.8 * k, 0.87 * k] as const, curbTop: Y + 0.1, water: Y + 0.065, jetTop: Y + 0.37, steps: [0.5 * k, 0.42 * k, 0.34 * k], stepH: 0.06 },
    arch: { w: 0.8 * k, depth: 0.12 * k, y0: Y + 0.18 + 0.002 },
    inlay: { z: 1.4 * k, half: 0.3 * k },
    // the audience side: two curved islands on the left, facing the fountain and the stage across it
    benches: [
      { a0: 192 * deg, a1: 238 * deg },
      { a0: 252 * deg, a1: 300 * deg },
    ],
    bench: { r0: 1.24 * k, r1: 1.4 * k, seat: Y + 0.085 },
    planters: [
      { x: 1.6 * k * Math.sin(70 * deg), z: 1.6 * k * Math.cos(70 * deg), tree: 0.8 },
      { x: -2.02 * k, z: 0.12 * k, tree: 0.8 },
      // the back corner stays low: T-6's corner totem behind it must stay visible
      { x: 0, z: -1.75 * k, tree: 0 },
    ],
    planter: { half: 0.24 * k, h: 0.26 },
    // the launch stage stands against the back-right edge (world z0, in front of the wall-A walkway) and faces
    // world +Z like the storefronts: the arch never hides its backdrop. Stage-local frame: front = +z.
    stage: { cx: 1.12 * k, cz: -1.12 * k, rot: -Math.PI / 4, half: 0.62 * k, depth: 0.25 * k, deck: Y + 0.1, screen: { half: 0.5 * k, y0: Y + 0.13, y1: Y + 0.5 } },
    poles: [45, 100, 235, 315].map((a) => ({ x: 1.65 * k * Math.sin(a * deg), z: 1.65 * k * Math.cos(a * deg) })),
    pole: { h: 0.86, r: 0.02 },
    hub: { y: Y + 1.62 },
    kiosks: [
      { kind: "coffee" as const, x: -0.74 * k, z: 1.52 * k },
      { kind: "info" as const, x: 0.74 * k, z: 1.52 * k },
    ],
    kiosk: { hx: 0.18 * k, hz: 0.13 * k, h: 0.42 },
  };
}
export type PlazaSpec = ReturnType<typeof plazaSpec>;

/** Every solid of the plaza as an oriented box in WORLD space (tree canopies included; flat inlays not). */
export function plazaVolumes(b: PlazaBounds): Obb[] {
  const s = plazaSpec(b);
  const { f } = s;
  const Y = DAIS_Y;
  const out: Obb[] = [];
  const box = (name: string, x: number, z: number, hx: number, hz: number, y0: number, y1: number, rot = 0) => {
    const w = toWorld(f, x, z);
    out.push({ name, c: { x: w.x, y: (y0 + y1) / 2, z: w.z }, h: { x: hx, y: (y1 - y0) / 2, z: hz }, yaw: Math.PI / 4 + rot });
  };
  // fountain (curb + water + jets + plinth steps) and the arch on top
  // the round fountain as 4 crossed slabs (a tight cover of the disc)
  const R = s.fountain.curb[1];
  for (const a of [0, 45, 90, 135]) box("fountain", 0, 0, R * 0.96, R * 0.42, Y, s.fountain.jetTop + 0.02, (a * Math.PI) / 180);
  const sA = s.arch.w / 38;
  box("arch", 0, 0, s.arch.w / 2 + 0.04, s.arch.depth / 2 + 0.04, s.arch.y0, s.arch.y0 + 57 * sA + 0.06);
  // curved benches: the chord box of each arc
  for (const [i, bn] of s.benches.entries()) {
    const am = (bn.a0 + bn.a1) / 2;
    const hw = s.bench.r1 * Math.sin((bn.a1 - bn.a0) / 2);
    const rIn = s.bench.r0 * Math.cos((bn.a1 - bn.a0) / 2);
    const rm = (rIn + s.bench.r1) / 2;
    box(`bench-${i}`, rm * Math.sin(am), rm * Math.cos(am), hw, (s.bench.r1 - rIn) / 2, Y, s.bench.seat + 0.075, am);
  }
  // planters (+ tree canopy)
  for (const [i, p] of s.planters.entries()) {
    const top = Y + s.planter.h + (p.tree ? 0.78 * p.tree : 0.16);
    // planters are square to the world (= to the plaza edges)
    box(`planter-${i}`, p.x, p.z, s.planter.half + (p.tree ? 0.1 : 0.03), s.planter.half + (p.tree ? 0.1 : 0.03), Y, top, -Math.PI / 4);
  }
  // stage deck + LED backdrop + truss
  const st = s.stage;
  const sl = (x: number, z: number) => ({ x: st.cx + x * Math.cos(st.rot) + z * Math.sin(st.rot), z: st.cz - x * Math.sin(st.rot) + z * Math.cos(st.rot) });
  const sc = sl(0, 0.045); // deck + front steps
  box("stage", sc.x, sc.z, st.half, st.depth + 0.045, Y, st.deck + 0.14, st.rot); // deck + speakers
  const ss = sl(0, -st.depth + 0.06);
  box("stage-screen", ss.x, ss.z, st.screen.half + 0.06, 0.05, st.deck, st.screen.y1 + 0.06, st.rot);
  // festoon poles
  for (const [i, p] of s.poles.entries()) box(`pole-${i}`, p.x, p.z, 0.05, 0.05, Y, Y + s.pole.h + 0.04);
  // kiosks
  for (const kq of s.kiosks) box(`kiosk-${kq.kind}`, kq.x, kq.z, s.kiosk.hx + 0.03, s.kiosk.hz + 0.05, Y, Y + s.kiosk.h + 0.06);
  // festoon strings (hub above the arch -> each pole top, and pole to pole around), thin boxes per segment
  for (const [i, sp] of festoonSpans(s).entries()) for (const seg of festoonSpan(sp.a, sp.b, 4)) {
    const mx = (seg[0].x + seg[1].x) / 2,
      mz = (seg[0].z + seg[1].z) / 2;
    const len = Math.hypot(seg[1].x - seg[0].x, seg[1].z - seg[0].z);
    box(`festoon-${i}`, mx, mz, len / 2 + 0.02, 0.03, Math.min(seg[0].y, seg[1].y) - 0.03, Math.max(seg[0].y, seg[1].y) + 0.03, -Math.atan2(seg[1].z - seg[0].z, seg[1].x - seg[0].x));
  }
  return out;
}

/** Every festoon span in local coords: hub -> pole tops, then pole to pole around the rotunda. */
export function festoonSpans(s: PlazaSpec): { a: V3; b: V3 }[] {
  const top = (p: { x: number; z: number }) => ({ x: p.x, y: DAIS_Y + s.pole.h, z: p.z });
  const hub = { x: 0, y: s.hub.y, z: 0 };
  return [...s.poles.map((p) => ({ a: hub, b: top(p) })), ...s.poles.map((p, i) => ({ a: top(p), b: top(s.poles[(i + 1) % s.poles.length]) }))];
}

/** A sagging festoon string from a to b (quadratic sag), as n segments in local coords. */
export function festoonSpan(a: V3, b: V3, n: number, sag = 0.09): [V3, V3][] {
  const pts: V3[] = [];
  for (let i = 0; i <= n; i++) pts.push(festoonAt(a, b, i / n, sag));
  return pts.slice(1).map((p, i) => [pts[i], p]);
}
export function festoonAt(a: V3, b: V3, t: number, sag = 0.09): V3 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t), z: a.z + (b.z - a.z) * t };
}

/** Pair-check props (scripts/terrace-overlap.ts format): footprint OBB in XZ + Y range. */
export function plazaProps(b: PlazaBounds) {
  return plazaVolumes(b)
    .filter((v) => !v.name.startsWith("festoon"))
    .map((v) => ({ name: `plaza-${v.name}`, cx: v.c.x, cz: v.c.z, hx: v.h.x, hz: v.h.z, rot: v.yaw, y0: v.c.y - v.h.y, y1: v.c.y + v.h.y }));
}

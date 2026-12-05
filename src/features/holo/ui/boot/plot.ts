/**
 * The CRT intro PLOTS the real district: C-2's road network (generateDistrict, same seed as the 3D map)
 * and the live room blocks, projected through the 3D map's HOME camera, so that after the zoom through
 * the glass the drawing lands exactly on the real city (the match-cut).
 *
 * Everything is drawn ONCE into an encoded "plot" canvas, uploaded once; the CRT shader reveals it with
 * two uniforms (no per-frame canvas work):
 *   R = line coverage x brightness
 *   G = road trace time (0..1) x R      -> a road pixel is shown when time <= uPlotT (pen head = just below)
 *   B = block appear time (0..1) x R    -> a block outline is shown when time <= uBlockT (rooms loading)
 * Dividing G or B by R in the shader recovers the time independent of anti-aliasing coverage.
 */
import type { LiveRoom } from "@/lib/rooms";

export type Project = (x: number, y: number, z: number) => { x: number; y: number };

/** The boot screen geometry the plot is aligned with. */
export type PlotFrame = {
  /** viewport (CSS px) */
  vw: number;
  vh: number;
  /** CRT content size (px) and the CRT screen rect on the viewport (CSS px) */
  W: number;
  H: number;
  rectW: number;
  /** zoom factor the exit ends at: the plotted map is drawn 1/zoom of its real size and grows into place */
  zoom: number;
  /** plot canvas pixels per content pixel */
  scale: number;
};

const MAP_CELL = 40; // district metres per room cell (src/features/holo/map/district.ts CELL)

/**
 * Projector for the 3D map's home view at this viewport. Prefers C-2's own `projectHome` export
 * (exact, follows any camera change); falls back to the same fit computed here with C-2's HoloCamera.
 */
export async function homeProjector(rooms: LiveRoom[], vw: number, vh: number): Promise<Project> {
  const mapMod = (await import("@/features/holo/map")) as unknown as Record<string, unknown>;
  const ph = mapMod.projectHome as ((r: LiveRoom[], w: number, h: number) => Project) | undefined;
  if (typeof ph === "function") {
    try {
      return ph(rooms, vw, vh);
    } catch {}
  }
  const [THREE, camMod] = await Promise.all([import("three"), import("@/features/holo/map/camera")]);
  const hc = new camMod.HoloCamera();
  hc.setSize(vw, vh);
  const cam = new THREE.PerspectiveCamera(34, vw / Math.max(1, vh), 1, 30000);
  // same home fit as the engine (frameHome): core box incl. block height fills ~68% of the short side
  let x0 = -MAP_CELL, x1 = MAP_CELL, z0 = -MAP_CELL, z1 = MAP_CELL;
  for (const r of rooms) {
    const cx = (r.x - 0.5) * MAP_CELL;
    const cz = (r.y - 0.5) * MAP_CELL;
    x0 = Math.min(x0, cx - MAP_CELL / 2);
    x1 = Math.max(x1, cx + MAP_CELL / 2);
    z0 = Math.min(z0, cz - MAP_CELL / 2);
    z1 = Math.max(z1, cz + MAP_CELL / 2);
  }
  const st = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, dist: 2000, heading: 0 };
  const v = new THREE.Vector3();
  const fillAt = (dist: number) => {
    st.dist = dist;
    hc.apply(cam, st);
    let sx0 = Infinity, sx1 = -Infinity, sy0 = Infinity, sy1 = -Infinity;
    for (const x of [x0, x1])
      for (const z of [z0, z1])
        for (const y of [0, 24]) {
          v.set(x, y, z).project(cam);
          sx0 = Math.min(sx0, v.x);
          sx1 = Math.max(sx1, v.x);
          sy0 = Math.min(sy0, v.y);
          sy1 = Math.max(sy1, v.y);
        }
    const pw = ((sx1 - sx0) / 2) * vw;
    const pH = ((sy1 - sy0) / 2) * vh;
    return Math.max(Math.max(pw, pH) / Math.min(vw, vh) / 0.68, pw / (vw * 0.92), pH / (vh * 0.8));
  };
  let lo = Math.max(camMod.MIN_DIST, 260);
  let hi = 2400;
  for (let i = 0; i < 22; i++) {
    const mid = Math.sqrt(lo * hi);
    if (fillAt(mid) > 1) lo = mid;
    else hi = mid;
  }
  st.dist = hi;
  hc.apply(cam, st);
  const out = { x: 0, y: 0 };
  return (x, y, z) => {
    v.set(x, y, z).project(cam);
    // behind the camera: push far off-screen so the segment is clipped
    if (v.z > 1) return { x: -1e5, y: -1e5 };
    out.x = ((v.x + 1) / 2) * vw;
    out.y = ((1 - v.y) / 2) * vh;
    return { x: out.x, y: out.y };
  };
}

function safe<A, R>(fn: ((a: A) => R) | undefined, a: A): R | null {
  if (typeof fn !== "function") return null;
  try {
    const r = fn(a);
    return r && Number.isFinite((r as { h?: number }).h) ? r : null;
  } catch {
    return null;
  }
}

/** Rough room-load order: the Tribe Center first, then brands from the centre outward. */
function roomOrder(rooms: LiveRoom[]) {
  return [...rooms].sort((a, b) => Math.hypot(a.x - 0.5, a.y - 0.5) - Math.hypot(b.x - 0.5, b.y - 0.5));
}

/**
 * Build the encoded plot canvas. Returns null when the district module fails to load.
 * Cost: one pass over the road polylines (a few thousand short strokes), done once after power-on.
 */
export async function buildPlot(rooms: LiveRoom[], f: PlotFrame, project: Project): Promise<HTMLCanvasElement | null> {
  const [{ generateDistrict }, layout, mapMod] = await Promise.all([
    import("@/features/holo/map/district"),
    import("@/features/holo/blocks/layout"),
    import("@/features/holo/map") as Promise<unknown> as Promise<Record<string, unknown>>,
  ]);
  type BoxM = { x: number; z: number; w: number; d: number; h: number };
  // C-2's exact building boxes when exported; layout.ts otherwise
  // C-2: the brand ring depends on the whole room list, so pass it (C-4 wiring, relayed from C-2)
  const boxFn = mapMod.buildingBox as ((r: LiveRoom, cell?: number, sponsored?: readonly string[], all?: readonly LiveRoom[]) => BoxM) | undefined;
  const buildingBox = boxFn ? (r: LiveRoom) => boxFn(r, MAP_CELL, undefined, rooms) : undefined;
  const hubBox = mapMod.hubBox as (() => BoxM) | undefined;
  const district = generateDistrict({ lanes: true });
  const PW = Math.round(f.W * f.scale);
  const PH = Math.round(f.H * f.scale);
  const cv = document.createElement("canvas");
  cv.width = PW;
  cv.height = PH;
  const c = cv.getContext("2d");
  if (!c) return null;
  c.fillStyle = "#000";
  c.fillRect(0, 0, PW, PH);
  c.lineCap = "round";
  c.lineJoin = "round";

  // viewport CSS px -> plot px (content centre = viewport centre; the exit zoom grows it back to 1:1)
  const k = (f.W / f.rectW / f.zoom) * f.scale;
  const cx = PW / 2;
  const cy = PH / 2;
  const toPlot = (x: number, y: number, z: number) => {
    const p = project(x, y, z);
    return { x: cx + (p.x - f.vw / 2) * k, y: cy + (p.y - f.vh / 2) * k };
  };
  const enc = (bright: number, g: number, b: number) =>
    `rgb(${Math.round(bright * 255)},${Math.round(bright * g * 255)},${Math.round(bright * b * 255)})`;
  const margin = 8;
  const inside = (x: number, y: number) => x > -margin && y > -margin && x < PW + margin && y < PH + margin;

  // ---- blocks first (roads draw over them): wire boxes like the brand mark, appearing as rooms load
  const ordered = roomOrder(rooms);
  const n = ordered.length + 1;
  const box = (wx: number, wz: number, fw: number, fd: number, h: number, t: number, bright: number) => {
    const hw = fw / 2;
    const hd = fd / 2;
    const xs = [wx - hw, wx + hw, wx + hw, wx - hw];
    const zs = [wz - hd, wz - hd, wz + hd, wz + hd];
    const b0 = xs.map((x, i) => toPlot(x, 0, zs[i]));
    const b1 = xs.map((x, i) => toPlot(x, h, zs[i]));
    if (!b1.some((p) => inside(p.x, p.y)) && !b0.some((p) => inside(p.x, p.y))) return;
    c.strokeStyle = enc(bright, 0, Math.max(1 / 255, t));
    c.lineWidth = Math.max(1, 0.9 * f.scale);
    c.beginPath();
    for (const ring of [b0, b1]) {
      ring.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
      c.closePath();
    }
    for (let i = 0; i < 4; i++) {
      c.moveTo(b0[i].x, b0[i].y);
      c.lineTo(b1[i].x, b1[i].y);
    }
    c.stroke();
  };
  const hub = safe(hubBox, undefined) ?? { x: 0, z: 0, w: layout.HUB_FOOT * MAP_CELL, d: layout.HUB_FOOT * MAP_CELL, h: layout.HUB_H * MAP_CELL };
  box(hub.x, hub.z, hub.w, hub.d, hub.h, 0.02, 1);
  ordered.forEach((r, i) => {
    const t = 0.06 + (0.9 * (i + 1)) / n;
    const bb = safe(buildingBox, r);
    if (bb) return box(bb.x, bb.z, bb.w, bb.d, bb.h, t, 0.9);
    const h = layout.blockHeight(layout.floorsFor(r.netVotes), MAP_CELL);
    box((r.x - 0.5) * MAP_CELL, (r.y - 0.5) * MAP_CELL, layout.FOOT * MAP_CELL, layout.FOOT * MAP_CELL, h, t, 0.9);
  });

  // ---- roads: each one traces from its first point to its last; arterials and the coast lead
  const roads = district.roads;
  const pts: { x: number; y: number }[] = [];
  const meta = roads.map((r) => {
    const p = r.pts;
    const mx = p[(p.length >> 2) * 2];
    const mz = p[(p.length >> 2) * 2 + 1];
    return { r, d: Math.min(1, Math.hypot(mx, mz) / 1400) };
  });
  const WIDTH = [1.7, 1.15, 0.8, 1.3];
  const BRIGHT = [1, 0.78, 0.5, 0.62];
  const timing = (cls: number, d: number): [number, number] => {
    if (cls === 0) return [0.02 + d * 0.18, 0.34];
    if (cls === 3) return [0.06 + d * 0.2, 0.42];
    if (cls === 1) return [0.18 + d * 0.38, 0.22];
    return [0.34 + d * 0.42, 0.16];
  };
  // lanes first, arterials last, so the strongest lines win where they overlap
  meta.sort((a, b) => b.r.cls - a.r.cls);
  for (const { r, d } of meta) {
    const p = r.pts;
    const m = p.length / 2;
    if (m < 2) continue;
    pts.length = 0;
    let any = false;
    for (let i = 0; i < m; i++) {
      const q = toPlot(p[i * 2], 0, p[i * 2 + 1]);
      pts.push(q);
      if (!any && inside(q.x, q.y)) any = true;
    }
    if (!any) continue;
    const [t0, dur] = timing(r.cls, d);
    // cumulative screen length so the pen moves at an even speed along the road
    let total = 0;
    for (let i = 1; i < m; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (total < 0.5) continue;
    c.lineWidth = Math.max(0.8, WIDTH[r.cls] * f.scale * 0.9);
    const bright = BRIGHT[r.cls];
    // strokes in short runs: one colour (time) per run of ~3 plot px
    let acc = 0;
    let i = 1;
    while (i < m) {
      const start = i - 1;
      let runLen = 0;
      while (i < m && runLen < 3 * f.scale) {
        runLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
        i++;
      }
      const tt = Math.min(1, t0 + dur * ((acc + runLen * 0.5) / total));
      acc += runLen;
      const a = pts[start];
      if (!inside(a.x, a.y) && !inside(pts[i - 1].x, pts[i - 1].y)) continue;
      c.strokeStyle = enc(bright, Math.max(1 / 255, tt), 0);
      c.beginPath();
      c.moveTo(a.x, a.y);
      for (let j = start + 1; j < i; j++) c.lineTo(pts[j].x, pts[j].y);
      c.stroke();
    }
  }
  return cv;
}

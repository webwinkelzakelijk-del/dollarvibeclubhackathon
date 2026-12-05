/**
 * HOLO flat map background: H-2's district (same roads, coast and river as the 3D map) drawn top-down on a 2D
 * canvas. Glow without shadowBlur (slow on weak phones): each road is stroked three times with additive blending
 * (wide faint halo, mid glow, bright core). Redrawn only when the view settles; during a gesture the last frame
 * is moved with a CSS transform (see FlatWorld).
 */
import { generateDistrict, CELL, CORE_R, type District } from "@/features/holo/map/district";

export type View = { cx: number; cz: number; s: number }; // world centre (m) + CSS px per metre

let district: District | null = null;
/** generated once per page (deterministic seed, same as the 3D map) */
export function getDistrict(): District {
  if (!district) district = generateDistrict({ lanes: false });
  return district;
}

const ROAD = [
  { w: 2.2, core: "rgba(114,198,189,0.75)", glow: "rgba(114,198,189,0.16)", halo: "rgba(114,198,189,0.045)" }, // arterial
  { w: 1.3, core: "rgba(114,198,189,0.5)", glow: "rgba(114,198,189,0.1)", halo: "rgba(114,198,189,0)" }, // street
  { w: 0.8, core: "rgba(114,198,189,0.35)", glow: "rgba(114,198,189,0.06)", halo: "rgba(114,198,189,0)" }, // lane
  { w: 1.6, core: "rgba(114,198,189,0.7)", glow: "rgba(114,198,189,0.14)", halo: "rgba(114,198,189,0.05)" }, // coast / bank
];

export function drawBackground(cv: HTMLCanvasElement, v: View, w: number, h: number, dpr: number) {
  const W = Math.max(1, Math.round(w * dpr));
  const H = Math.max(1, Math.round(h * dpr));
  if (cv.width !== W) cv.width = W;
  if (cv.height !== H) cv.height = H;
  const g = cv.getContext("2d");
  if (!g) return;
  const d = getDistrict();
  const k = v.s * dpr;
  const ox = W / 2 - v.cx * k;
  const oz = H / 2 - v.cz * k;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "source-over";
  // terrain: deep navy with a soft lift around the district core
  const grad = g.createRadialGradient(ox, oz, 0, ox, oz, Math.max(W, H) * 0.9 + CORE_R * k);
  grad.addColorStop(0, "#10151d");
  grad.addColorStop(0.45, "#0c1017");
  grad.addColorStop(1, "#10151d");
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  g.setTransform(k, 0, 0, k, ox, oz);
  // water
  const poly = (pts: Float32Array) => {
    g.beginPath();
    for (let i = 0; i < pts.length; i += 2) (i ? g.lineTo : g.moveTo).call(g, pts[i], pts[i + 1]);
    g.closePath();
  };
  g.fillStyle = "#010612";
  poly(d.sea);
  g.fill();
  poly(d.river);
  g.fill();

  // plot grid in the core (the cells rooms stand on), only when it reads
  if (CELL * v.s > 14) {
    const r = CORE_R;
    g.lineWidth = 1 / k;
    g.strokeStyle = "rgba(244,241,233,0.07)";
    g.beginPath();
    for (let x = -r; x <= r; x += CELL) {
      g.moveTo(x, -r);
      g.lineTo(x, r);
    }
    for (let z = -r; z <= r; z += CELL) {
      g.moveTo(-r, z);
      g.lineTo(r, z);
    }
    g.stroke();
  }

  // roads: three additive passes (halo, glow, core); widths in screen px, growing gently with zoom
  g.globalCompositeOperation = "lighter";
  g.lineCap = "round";
  g.lineJoin = "round";
  const zoomW = Math.min(1.8, Math.max(0.6, Math.sqrt(v.s)));
  for (const pass of [0, 1, 2] as const) {
    for (let c = 3; c >= 0; c--) {
      const st = ROAD[c];
      if (pass === 0 && st.halo.endsWith(",0)")) continue;
      g.strokeStyle = pass === 0 ? st.halo : pass === 1 ? st.glow : st.core;
      g.lineWidth = ((st.w * zoomW * (pass === 0 ? 7 : pass === 1 ? 2.8 : 1)) * dpr) / k;
      g.beginPath();
      for (const road of d.roads) {
        if (road.cls !== c) continue;
        const p = road.pts;
        g.moveTo(p[0], p[1]);
        for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
      }
      g.stroke();
    }
  }
  g.globalCompositeOperation = "source-over";
  g.setTransform(1, 0, 0, 1, 0, 0);
}

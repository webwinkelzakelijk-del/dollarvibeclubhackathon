/**
 * H-2 — CPU bakes done once at mount (no per-frame work):
 *  - data texture (RGBA8, N x N over [-MAP_HALF, MAP_HALF]^2): R height, G water mask (soft), B road glow (soft)
 *  - minimap base canvas (top-down, roads + water), drawn with Canvas2D.
 */
import { MAP_HALF, fbm, type District } from "./district";
import { CITY_CSS } from "./palette";

function boxBlur(src: Float32Array, n: number, r: number, passes: number) {
  const tmp = new Float32Array(src.length);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < n; y++) {
      let acc = 0;
      const row = y * n;
      for (let x = -r; x <= r; x++) acc += src[row + Math.min(n - 1, Math.max(0, x))];
      for (let x = 0; x < n; x++) {
        tmp[row + x] = acc / (2 * r + 1);
        acc += src[row + Math.min(n - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < n; x++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += tmp[Math.min(n - 1, Math.max(0, y)) * n + x];
      for (let y = 0; y < n; y++) {
        src[y * n + x] = acc / (2 * r + 1);
        acc += tmp[Math.min(n - 1, y + r + 1) * n + x] - tmp[Math.max(0, y - r) * n + x];
      }
    }
  }
}

function rasterize(n: number, draw: (ctx: CanvasRenderingContext2D, toPx: (v: number) => number) => void): Float32Array {
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, n, n);
  const toPx = (v: number) => ((v + MAP_HALF) / (2 * MAP_HALF)) * n;
  draw(ctx, toPx);
  const img = ctx.getImageData(0, 0, n, n).data;
  const out = new Float32Array(n * n);
  for (let i = 0; i < out.length; i++) out[i] = img[i * 4] / 255;
  return out;
}

function poly(ctx: CanvasRenderingContext2D, toPx: (v: number) => number, pts: Float32Array) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 2) {
    const x = toPx(pts[i]);
    const y = toPx(pts[i + 1]);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

export function bakeData(d: District, n: number): Uint8Array {
  const water = rasterize(n, (ctx, toPx) => {
    ctx.fillStyle = "#fff";
    poly(ctx, toPx, d.sea);
    poly(ctx, toPx, d.river);
  });
  boxBlur(water, n, Math.max(1, Math.round(n / 512)), 2);
  const glow = rasterize(n, (ctx, toPx) => {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const r of d.roads) {
      if (r.cls === 3) continue;
      ctx.strokeStyle = r.cls === 0 ? "#fff" : r.cls === 1 ? "#888" : "#333";
      ctx.lineWidth = r.cls === 0 ? 3 : 2;
      ctx.beginPath();
      for (let i = 0; i < r.pts.length; i += 2) {
        const x = toPx(r.pts[i]);
        const y = toPx(r.pts[i + 1]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });
  boxBlur(glow, n, Math.max(2, Math.round(n / 96)), 3);
  const out = new Uint8Array(n * n * 4);
  const s = (2 * MAP_HALF) / n;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const wx = -MAP_HALF + (x + 0.5) * s;
      const wz = -MAP_HALF + (y + 0.5) * s;
      // broad hills + ridged detail, lower near the water
      let h = fbm(wx * 0.00065 + 11, wz * 0.00065 + 4, 5, 3);
      const rid = 1 - Math.abs(fbm(wx * 0.0018 + 2, wz * 0.0018 + 8, 3, 9) * 2 - 1);
      h = h * 0.8 + rid * rid * 0.25;
      const i = y * n + x;
      h *= 1 - water[i] * 0.6;
      out[i * 4] = Math.max(0, Math.min(255, Math.round(h * 255)));
      out[i * 4 + 1] = Math.round(water[i] * 255);
      out[i * 4 + 2] = Math.round(Math.min(1, glow[i] * 2.2) * 255);
      out[i * 4 + 3] = 255;
    }
  }
  return out;
}

/** Top-down minimap base, drawn once. Size in px (square). */
export function bakeMinimap(d: District, size: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  const toPx = (v: number) => ((v + MAP_HALF) / (2 * MAP_HALF)) * size;
  ctx.fillStyle = CITY_CSS.void;
  ctx.fillRect(0, 0, size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size * 0.7);
  g.addColorStop(0, "#1a222d");
  g.addColorStop(1, CITY_CSS.canvas);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#07090d";
  poly(ctx, toPx, d.sea);
  poly(ctx, toPx, d.river);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const styles: [string, number][] = [
    ["rgba(114,198,189,0.95)", 1.1],
    ["rgba(114,198,189,0.5)", 0.7],
    ["rgba(86,102,117,0.55)", 0.5],
    ["rgba(244,241,233,0.45)", 0.8],
  ];
  for (const cls of [2, 1, 3, 0]) {
    const [col, w] = styles[cls];
    ctx.strokeStyle = col;
    ctx.lineWidth = w * (size / 256);
    ctx.beginPath();
    for (const r of d.roads) {
      if (r.cls !== cls) continue;
      for (let i = 0; i < r.pts.length; i += 2) {
        const x = toPx(r.pts[i]);
        const y = toPx(r.pts[i + 1]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  }
  return c;
}

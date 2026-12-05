/**
 * T-5 — canvas art for the entrance: the VIBE TRIBE LED wordmark band and the animated
 * "Trailer coming soon" placeholder shown on the big screen until /media/trailer.mp4 exists.
 * Shapes come from public/brand/vibe-tribe-mark.svg (Path2D understands SVG path data).
 */
const MARK = {
  slab: "M12 84 V91 L64 117 L116 91 V84 L64 110 Z",
  plaza: "M64 58 L116 84 L64 110 L12 84 Z",
  cross: "M38 71 L90 97 M90 71 L38 97",
  arch: "M45 90 V52 A19 19 0 0 1 83 52 V90 H74 V54 A10 10 0 0 0 54 54 V90 Z",
  shine: "M45 90 V52 A19 19 0 0 1 64 33",
  signal: "M55 20 A12 12 0 0 1 73 20",
};
const GOLD = "#F2C06B";
const TEAL = "#72C6BD";
const INK = "#10151D";
const CREAM = "#F4F1E9";
const FONT = `"Inter", "Segoe UI", system-ui, -apple-system, sans-serif`;

/** Draw the Vibe Tribe mark (128x128 svg space) at x,y with size px. */
export function drawMark(g: CanvasRenderingContext2D, x: number, y: number, size: number, glow = 0) {
  g.save();
  g.translate(x, y);
  g.scale(size / 128, size / 128);
  const gold = g.createLinearGradient(0, 0, 128, 128);
  gold.addColorStop(0, "#FFE3A3");
  gold.addColorStop(0.55, GOLD);
  gold.addColorStop(1, "#D89A3A");
  const teal = g.createLinearGradient(0, 0, 128, 0);
  teal.addColorStop(0, TEAL);
  teal.addColorStop(1, "#9BE7DE");
  g.globalAlpha = 0.55;
  g.fillStyle = "rgba(114,198,189,0.7)";
  g.fill(new Path2D(MARK.slab));
  g.globalAlpha = 1;
  g.fillStyle = INK;
  g.fill(new Path2D(MARK.plaza));
  g.lineJoin = "round";
  g.lineCap = "round";
  g.strokeStyle = teal;
  g.lineWidth = 3.2;
  g.stroke(new Path2D(MARK.plaza));
  g.strokeStyle = "rgba(114,198,189,0.45)";
  g.lineWidth = 1.6;
  g.stroke(new Path2D(MARK.cross));
  if (glow) {
    g.shadowColor = "rgba(242,192,107,0.9)";
    g.shadowBlur = 14 * glow;
  }
  g.fillStyle = gold;
  g.fill(new Path2D(MARK.arch));
  g.shadowBlur = 0;
  g.strokeStyle = "rgba(255,244,214,0.7)";
  g.lineWidth = 1.4;
  g.stroke(new Path2D(MARK.shine));
  if (glow) {
    g.shadowColor = "rgba(114,198,189,0.9)";
    g.shadowBlur = 12 * glow;
  }
  g.fillStyle = teal;
  g.beginPath();
  g.arc(64, 24, 3.4, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "rgba(114,198,189,0.8)";
  g.lineWidth = 1.8;
  g.stroke(new Path2D(MARK.signal));
  g.restore();
}

function spaced(g: CanvasRenderingContext2D, text: string, cx: number, y: number, track: number) {
  const chars = [...text];
  const widths = chars.map((c) => g.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + track * (chars.length - 1);
  let x = cx - total / 2;
  chars.forEach((c, i) => {
    g.fillText(c, x, y);
    x += widths[i] + track;
  });
  return total;
}

/** The LED wordmark band over the doors: mark + VIBE TRIBE in glowing gold on ink, teal underline. */
export function drawWordmark(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  const c = typeof document !== "undefined" ? document.createElement("canvas") : new OffscreenCanvas(w, h);
  c.width = w;
  c.height = h;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#151b25");
  bg.addColorStop(1, "#0b0f15");
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  // the text
  let fs = Math.round(h * 0.56);
  g.textBaseline = "middle";
  const mark = h * 0.92;
  let track = 0;
  let tw = 0;
  let total = 0;
  // shrink the type until mark + text fit in 88% of the band
  for (let i = 0; i < 12; i++) {
    g.font = `800 ${fs}px ${FONT}`;
    track = fs * 0.16;
    tw = [..."VIBE TRIBE"].reduce((a, ch) => a + g.measureText(ch).width, 0) + track * 9;
    total = mark * 0.9 + fs * 0.25 + tw;
    if (total <= w * 0.88) break;
    fs = Math.round(fs * 0.93);
  }
  const x0 = (w - total) / 2;
  drawMark(g, x0, (h - mark) / 2 + h * 0.02, mark, 1);
  const grad = g.createLinearGradient(0, h * 0.2, 0, h * 0.8);
  grad.addColorStop(0, "#FFE9B8");
  grad.addColorStop(0.5, GOLD);
  grad.addColorStop(1, "#E0A24A");
  g.shadowColor = "rgba(242,192,107,0.85)";
  g.shadowBlur = h * 0.12;
  g.fillStyle = grad;
  spaced(g, "VIBE TRIBE", x0 + mark * 0.9 + fs * 0.25 + tw / 2, h * 0.52, track);
  g.shadowBlur = 0;
  // teal LED rails top and bottom
  g.fillStyle = TEAL;
  g.globalAlpha = 0.9;
  g.fillRect(w * 0.04, h * 0.06, w * 0.92, Math.max(2, h * 0.025));
  g.fillRect(w * 0.04, h * 0.92, w * 0.92, Math.max(2, h * 0.025));
  g.globalAlpha = 1;
  return c;
}

/** "Trailer coming soon" placeholder frame at time t (s). Polished, calm motion: drifting glows, a light sweep, a pulse. */
export function drawPlaceholder(c: HTMLCanvasElement, t: number, first: boolean) {
  const g = c.getContext("2d");
  if (!g) return;
  const w = c.width,
    h = c.height;
  void first;
  // background
  const bg = g.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "#0c121b");
  bg.addColorStop(1, "#11262e");
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  // drifting glows
  const glow = (x: number, y: number, r: number, col: string) => {
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, col);
    rg.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = rg;
    g.fillRect(0, 0, w, h);
  };
  glow(w * (0.25 + 0.08 * Math.sin(t * 0.35)), h * (0.35 + 0.08 * Math.cos(t * 0.29)), w * 0.45, "rgba(114,198,189,0.28)");
  glow(w * (0.78 + 0.06 * Math.cos(t * 0.31)), h * (0.7 + 0.07 * Math.sin(t * 0.41)), w * 0.4, "rgba(242,192,107,0.22)");
  // perspective floor grid (the plaza), slowly scrolling toward the viewer
  g.save();
  g.strokeStyle = "rgba(114,198,189,0.16)";
  g.lineWidth = 1.5;
  const hz = h * 0.66;
  for (let i = -12; i <= 12; i++) {
    g.beginPath();
    g.moveTo(w / 2 + i * w * 0.02, hz);
    g.lineTo(w / 2 + i * w * 0.16, h);
    g.stroke();
  }
  const sc = (t * 0.25) % 1;
  for (let k = 0; k < 8; k++) {
    const f = Math.pow((k + sc) / 8, 2.2);
    const y = hz + (h - hz) * f;
    g.globalAlpha = 0.25 + 0.75 * f;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(w, y);
    g.stroke();
  }
  g.restore();
  // the mark, gently breathing
  const ms = h * 0.34 * (1 + 0.015 * Math.sin(t * 1.6));
  drawMark(g, w / 2 - ms / 2, h * 0.07, ms, 0.8 + 0.4 * Math.sin(t * 1.6));
  // VIBE TRIBE
  g.textBaseline = "middle";
  g.font = `800 ${Math.round(h * 0.085)}px ${FONT}`;
  g.fillStyle = GOLD;
  g.shadowColor = "rgba(242,192,107,0.6)";
  g.shadowBlur = h * 0.03;
  spaced(g, "VIBE TRIBE", w / 2, h * 0.5, h * 0.022);
  g.shadowBlur = 0;
  // Trailer coming soon (with a light sweep)
  g.font = `600 ${Math.round(h * 0.07)}px ${FONT}`;
  g.fillStyle = CREAM;
  const label = "Trailer coming soon";
  const lw = g.measureText(label).width;
  g.textAlign = "center";
  g.fillText(label, w / 2, h * 0.63);
  const sx = ((t * 0.32) % 1.6) - 0.3;
  const sweep = g.createLinearGradient(w * sx - w * 0.12, 0, w * sx + w * 0.12, 0);
  sweep.addColorStop(0, "rgba(255,255,255,0)");
  sweep.addColorStop(0.5, "rgba(255,255,255,0.9)");
  sweep.addColorStop(1, "rgba(255,255,255,0)");
  g.save();
  g.beginPath();
  g.rect(w / 2 - lw / 2, h * 0.585, lw, h * 0.09);
  g.clip();
  g.globalCompositeOperation = "lighter";
  g.globalAlpha = 0.45;
  g.fillStyle = sweep;
  g.fillRect(0, h * 0.585, w, h * 0.09);
  g.restore();
  g.textAlign = "start";
  // progress dots
  const n = 5;
  for (let i = 0; i < n; i++) {
    const ph = (t * 1.4 - i * 0.35) % (Math.PI * 2);
    const a = 0.25 + 0.75 * Math.max(0, Math.sin(ph));
    g.fillStyle = i % 2 ? `rgba(242,192,107,${a})` : `rgba(114,198,189,${a})`;
    g.beginPath();
    g.arc(w / 2 + (i - (n - 1) / 2) * h * 0.05, h * 0.735, h * 0.011, 0, Math.PI * 2);
    g.fill();
  }
  // play badge (top-left) + caption
  g.fillStyle = "rgba(16,21,29,0.7)";
  roundRect(g, w * 0.03, h * 0.05, h * 0.36, h * 0.075, h * 0.035);
  g.fill();
  g.fillStyle = TEAL;
  g.beginPath();
  const bx = w * 0.03 + h * 0.035,
    by = h * 0.0875;
  g.moveTo(bx - h * 0.012, by - h * 0.018);
  g.lineTo(bx + h * 0.02, by);
  g.lineTo(bx - h * 0.012, by + h * 0.018);
  g.fill();
  g.font = `700 ${Math.round(h * 0.034)}px ${FONT}`;
  g.fillStyle = CREAM;
  g.fillText("THE TERRACE MALL", bx + h * 0.04, by + 1);
  // subtle scanlines + vignette
  g.fillStyle = "rgba(0,0,0,0.12)";
  for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
  const vg = g.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.65);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(0,0,0,0.45)");
  g.fillStyle = vg;
  g.fillRect(0, 0, w, h);
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

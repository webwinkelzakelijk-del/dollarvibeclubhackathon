/** T-5 — canvas art for Tribe Center: the launch-stage LED backdrop and the kiosk signs. */
import { drawMark } from "@/features/terrace/dome/screen";

const GOLD = "#F2C06B";
const TEAL = "#72C6BD";
const CREAM = "#F4F1E9";
const FONT = `"Inter", "Segoe UI", system-ui, -apple-system, sans-serif`;

function fit(g: CanvasRenderingContext2D, text: string, weight: number, size: number, maxW: number) {
  let fs = size;
  for (let i = 0; i < 16; i++) {
    g.font = `${weight} ${fs}px ${FONT}`;
    if (g.measureText(text).width <= maxW) break;
    fs = Math.round(fs * 0.93);
  }
  return fs;
}

/** The stage's panoramic LED backdrop: mark + a title + a subtitle, on a deep gradient with LED texture. */
export function drawStage(c: HTMLCanvasElement, title: string, sub: string) {
  const g = c.getContext("2d")!;
  const w = c.width,
    h = c.height;
  const bg = g.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "#0d1420");
  bg.addColorStop(0.55, "#132a33");
  bg.addColorStop(1, "#21182a");
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  // soft stage glows
  const glow = (x: number, y: number, r: number, col: string) => {
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, col);
    rg.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = rg;
    g.fillRect(0, 0, w, h);
  };
  glow(w * 0.18, h * 0.5, h * 0.9, "rgba(242,192,107,0.28)");
  glow(w * 0.85, h * 0.3, h * 0.9, "rgba(114,198,189,0.25)");
  // light rays from the top
  g.save();
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < 7; i++) {
    const x = w * (0.1 + i * 0.135);
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, i % 2 ? "rgba(114,198,189,0.16)" : "rgba(242,192,107,0.16)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(x - w * 0.012, 0);
    g.lineTo(x + w * 0.012, 0);
    g.lineTo(x + w * 0.07, h);
    g.lineTo(x - w * 0.07, h);
    g.fill();
  }
  g.restore();
  // the mark
  const m = h * 0.78;
  drawMark(g, w * 0.04, (h - m) / 2, m, 1.2);
  // text
  const x0 = w * 0.04 + m + w * 0.03;
  const maxW = w - x0 - w * 0.04;
  g.textBaseline = "middle";
  let fs = fit(g, title, 900, Math.round(h * 0.34), maxW);
  g.font = `900 ${fs}px ${FONT}`;
  const grad = g.createLinearGradient(0, h * 0.2, 0, h * 0.6);
  grad.addColorStop(0, "#FFF1C9");
  grad.addColorStop(0.5, GOLD);
  grad.addColorStop(1, "#D8963A");
  g.fillStyle = grad;
  g.shadowColor = "rgba(242,192,107,0.7)";
  g.shadowBlur = h * 0.06;
  g.fillText(title, x0, h * 0.4);
  g.shadowBlur = 0;
  fs = fit(g, sub, 600, Math.round(h * 0.15), maxW);
  g.font = `600 ${fs}px ${FONT}`;
  g.fillStyle = CREAM;
  g.fillText(sub, x0, h * 0.72);
  g.fillStyle = TEAL;
  g.fillRect(x0, h * 0.86, Math.min(maxW, w * 0.3), Math.max(3, h * 0.018));
  // LED pixel grid
  g.fillStyle = "rgba(0,0,0,0.18)";
  const step = Math.max(3, Math.round(h / 90));
  for (let y = 0; y < h; y += step) g.fillRect(0, y, w, 1);
  for (let x = 0; x < w; x += step) g.fillRect(x, 0, 1, h);
}

/** Two kiosk signs side by side (left: COFFEE, right: INFO), 512 x 128. */
export function drawSigns(c: HTMLCanvasElement) {
  const g = c.getContext("2d")!;
  const w = c.width,
    h = c.height;
  const half = w / 2;
  for (const [i, text, col, bg] of [
    [0, "COFFEE", GOLD, "#2a1d14"],
    [1, "i  INFO", TEAL, "#0f1c22"],
  ] as const) {
    const x = i * half;
    g.fillStyle = bg;
    g.fillRect(x, 0, half, h);
    g.strokeStyle = col;
    g.lineWidth = h * 0.05;
    g.strokeRect(x + h * 0.08, h * 0.08, half - h * 0.16, h * 0.84);
    g.textAlign = "center";
    g.textBaseline = "middle";
    const fs = fit(g, text, 800, Math.round(h * 0.5), half * 0.8);
    g.font = `800 ${fs}px ${FONT}`;
    g.fillStyle = col;
    g.shadowColor = col;
    g.shadowBlur = h * 0.12;
    g.fillText(text, x + half / 2, h * 0.54);
    g.shadowBlur = 0;
  }
}

/** Vertical warm glow (bright at the bottom) for the arch uplights. */
export function drawGlow(c: HTMLCanvasElement) {
  const g = c.getContext("2d")!;
  const w = c.width,
    h = c.height;
  const gr = g.createLinearGradient(0, h, 0, 0);
  gr.addColorStop(0, "rgba(255,255,255,0.95)");
  gr.addColorStop(0.4, "rgba(255,255,255,0.35)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  const side = g.createLinearGradient(0, 0, w, 0);
  side.addColorStop(0, "rgba(0,0,0,1)");
  side.addColorStop(0.5, "rgba(0,0,0,0)");
  side.addColorStop(1, "rgba(0,0,0,1)");
  g.globalCompositeOperation = "destination-out";
  g.fillStyle = side;
  g.fillRect(0, 0, w, h);
}

/**
 * T-6 — what an ad screen shows, painted on a 2D canvas (used as a CanvasTexture on an emissive plane).
 *   sponsor card: brand-colour field, logo tile, name, headline/tagline, "Visit ›" pill, AD / DEMO tag
 *   advertise card: dark field, Vibe Tribe mark, "Advertise here", "Book this screen"
 * Layout adapts to the screen's aspect: strip (fascia), landscape (stage wall), portrait (totem, banner),
 * wrap (column band, repeated around the column).
 */
export type AdCard =
  | { type: "sponsor"; key: string; slug: string; name: string; line: string; brand: string; accent: string | null; demo: boolean; logo: HTMLImageElement | null }
  | { type: "advertise"; key: string };

const FONT = `"Geist", "Inter", "Segoe UI", system-ui, sans-serif`;
const GOLD = "#F2C06B";
const TEAL = "#72C6BD";
const INK = "#10151D";
const CREAM = "#F4F1E9";

let mark: HTMLImageElement | null = null;
const markWaiters = new Set<() => void>();
/** the Vibe Tribe mark (public/brand), loaded once; `onReady` repaints the advertise cards */
export function vibeMark(onReady?: () => void): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  if (!mark) {
    mark = new Image();
    mark.decoding = "async";
    mark.onload = () => {
      markWaiters.forEach((f) => f());
      markWaiters.clear();
    };
    mark.src = "/brand/mark-512.png";
  }
  if (mark.complete && mark.naturalWidth) return mark;
  if (onReady) markWaiters.add(onReady);
  return null;
}

function rgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const v = h.length === 3 ? h.split("").map((c) => parseInt(c + c, 16)) : [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return [v[0] || 0, v[1] || 0, v[2] || 0];
}
function lum(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function shade(hex: string, k: number): string {
  const [r, g, b] = rgb(hex);
  const f = (c: number) => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
function fitFont(g: CanvasRenderingContext2D, text: string, weight: number, max: number, maxW: number, min = 8): number {
  let s = max;
  g.font = `${weight} ${s}px ${FONT}`;
  while (s > min && g.measureText(text).width > maxW) {
    s = Math.floor(s * 0.92);
    g.font = `${weight} ${s}px ${FONT}`;
  }
  return s;
}
/** wrap text into at most `lines` lines (ellipsis on the last) */
function wrap(g: CanvasRenderingContext2D, text: string, maxW: number, lines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? cur + " " + w : w;
    if (g.measureText(t).width <= maxW || !cur) cur = t;
    else {
      out.push(cur);
      cur = w;
      if (out.length === lines) break;
    }
  }
  if (out.length < lines && cur) out.push(cur);
  if (out.length === lines && words.join(" ").length > out.join(" ").length) {
    let last = out[lines - 1];
    while (last.length > 1 && g.measureText(last + "…").width > maxW) last = last.slice(0, -1);
    out[lines - 1] = last + "…";
  }
  return out;
}
function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, Math.min(r, h / 2, w / 2));
}

/** LED pixel grid + soft scanline sheen (only on medium/high) */
function ledTexture(g: CanvasRenderingContext2D, W: number, H: number, pitch: number) {
  g.save();
  g.globalAlpha = 0.16;
  g.fillStyle = "#000";
  for (let x = pitch - 1; x < W; x += pitch) g.fillRect(x, 0, 1, H);
  for (let y = pitch - 1; y < H; y += pitch) g.fillRect(0, y, W, 1);
  g.restore();
  const sheen = g.createLinearGradient(0, 0, 0, H);
  sheen.addColorStop(0, "rgba(255,255,255,0.10)");
  sheen.addColorStop(0.45, "rgba(255,255,255,0)");
  sheen.addColorStop(1, "rgba(0,0,0,0.12)");
  g.fillStyle = sheen;
  g.fillRect(0, 0, W, H);
}

function logoTile(g: CanvasRenderingContext2D, c: Extract<AdCard, { type: "sponsor" }>, x: number, y: number, s: number) {
  roundRect(g, x, y, s, s, s * 0.18);
  g.fillStyle = "#ffffff";
  g.fill();
  if (c.logo && c.logo.complete && c.logo.naturalWidth) {
    const p = s * 0.12;
    g.save();
    roundRect(g, x, y, s, s, s * 0.18);
    g.clip();
    g.drawImage(c.logo, x + p, y + p, s - 2 * p, s - 2 * p);
    g.restore();
  } else {
    g.fillStyle = c.brand;
    g.font = `800 ${Math.round(s * 0.52)}px ${FONT}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(initials(c.name), x + s / 2, y + s / 2 + s * 0.03);
  }
}
function initials(name: string) {
  const w = name.replace(/[^\p{L}\p{N} ]/gu, "").split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "") + (w[1]?.[0] ?? "")).toUpperCase() || "•";
}
function tag(g: CanvasRenderingContext2D, text: string, x: number, y: number, h: number, fg: string, bg: string, alignRight = true) {
  g.font = `800 ${Math.round(h * 0.62)}px ${FONT}`;
  const w = g.measureText(text).width + h * 0.7;
  const x0 = alignRight ? x - w : x;
  roundRect(g, x0, y, w, h, h * 0.3);
  g.fillStyle = bg;
  g.fill();
  g.fillStyle = fg;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, x0 + w / 2, y + h / 2 + h * 0.04);
  return w;
}
function pill(g: CanvasRenderingContext2D, text: string, cx: number, cy: number, h: number, fg: string, bg: string) {
  g.font = `800 ${Math.round(h * 0.5)}px ${FONT}`;
  const w = g.measureText(text).width + h * 1.1;
  roundRect(g, cx - w / 2, cy - h / 2, w, h, h / 2);
  g.fillStyle = bg;
  g.fill();
  g.fillStyle = fg;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, cx, cy + h * 0.04);
  return w;
}

export type PaintOpts = { led: boolean; wrapRepeat?: number };

/** Paint one card on the whole canvas. */
export function paintCard(cv: HTMLCanvasElement, card: AdCard, opts: PaintOpts) {
  const g = cv.getContext("2d")!;
  const W = cv.width,
    H = cv.height;
  g.save();
  g.clearRect(0, 0, W, H);
  const rep = Math.max(1, opts.wrapRepeat ?? 1);
  const cw = W / rep;
  for (let i = 0; i < rep; i++) {
    g.save();
    g.translate(i * cw, 0);
    g.beginPath();
    g.rect(0, 0, cw, H);
    g.clip();
    if (card.type === "sponsor") paintSponsor(g, cw, H, card);
    else paintAdvertise(g, cw, H);
    g.restore();
  }
  if (opts.led) ledTexture(g, W, H, Math.max(3, Math.round(H / 64)));
  g.restore();
}

function background(g: CanvasRenderingContext2D, W: number, H: number, brand: string) {
  const grd = g.createLinearGradient(0, 0, W, H);
  grd.addColorStop(0, shade(brand, -0.55));
  grd.addColorStop(0.55, shade(brand, -0.18));
  grd.addColorStop(1, brand);
  g.fillStyle = grd;
  g.fillRect(0, 0, W, H);
  // diagonal light band
  g.save();
  g.globalAlpha = 0.1;
  g.fillStyle = "#fff";
  g.beginPath();
  g.moveTo(W * 0.55, 0);
  g.lineTo(W * 0.72, 0);
  g.lineTo(W * 0.52, H);
  g.lineTo(W * 0.35, H);
  g.fill();
  g.restore();
}

function paintSponsor(g: CanvasRenderingContext2D, W: number, H: number, c: Extract<AdCard, { type: "sponsor" }>) {
  background(g, W, H, c.brand);
  const dark = lum(c.brand) > 0.5;
  const fg = dark ? INK : "#ffffff";
  const sub = dark ? "rgba(16,21,29,0.78)" : "rgba(255,255,255,0.86)";
  const pillBg = c.accent && Math.abs(lum(c.accent) - lum(c.brand)) > 0.25 ? c.accent : dark ? INK : "#ffffff";
  const pillFg = lum(pillBg) > 0.5 ? INK : "#ffffff";
  const a = W / H;
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  const label = c.demo ? "DEMO" : "AD";
  if (a >= 2.2) {
    // strip / landscape: [logo] name / line ............ [Visit ›]
    const pad = H * 0.14;
    const s = H - pad * 2;
    logoTile(g, c, pad, pad, s);
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    const pillH = Math.min(H * 0.42, 120);
    g.font = `800 ${Math.round(pillH * 0.5)}px ${FONT}`;
    const pillW = g.measureText("Visit ›").width + pillH * 1.1;
    const tx = pad * 2 + s;
    const maxW = W - tx - pillW - pad * 3;
    const nameS = fitFont(g, c.name, 800, H * (a > 5 ? 0.42 : 0.3), maxW);
    g.fillStyle = fg;
    g.fillText(c.name, tx, H * 0.5 - (a > 5 ? H * 0.02 : H * 0.04));
    g.font = `500 ${Math.round(Math.min(nameS * 0.55, H * 0.2))}px ${FONT}`;
    g.fillStyle = sub;
    const line = wrap(g, c.line, maxW, a > 5 ? 1 : 2);
    line.forEach((l, i) => g.fillText(l, tx, H * 0.5 + nameS * 0.5 + i * nameS * 0.62 + H * 0.06));
    pill(g, "Visit ›", W - pad - pillW / 2, H / 2, pillH, pillFg, pillBg);
    tag(g, label, W - pad * 0.5, pad * 0.35, Math.max(14, H * 0.13), c.demo ? INK : fg, c.demo ? GOLD : "rgba(0,0,0,0.28)");
  } else if (a >= 1.25) {
    // landscape (stage media wall): big logo left; name, line and Visit stacked on the right
    const pad = H * 0.1;
    const s = H * 0.5;
    logoTile(g, c, pad * 1.3, (H - s) / 2, s);
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    const tx = pad * 2.6 + s;
    const maxW = W - tx - pad * 1.2;
    const nameS = fitFont(g, c.name, 800, H * 0.2, maxW);
    g.fillStyle = fg;
    g.fillText(c.name, tx, H * 0.36);
    g.font = `500 ${Math.round(nameS * 0.48)}px ${FONT}`;
    g.fillStyle = sub;
    wrap(g, c.line, maxW, 2).forEach((l, i) => g.fillText(l, tx, H * 0.36 + nameS * 0.75 + i * nameS * 0.62));
    const pillH = H * 0.13;
    g.font = `800 ${Math.round(pillH * 0.5)}px ${FONT}`;
    const pw = g.measureText("Visit ›").width + pillH * 1.1;
    pill(g, "Visit ›", tx + pw / 2, H * 0.78, pillH, pillFg, pillBg);
    tag(g, label, W - pad * 0.6, pad * 0.6, Math.max(14, H * 0.075), c.demo ? INK : fg, c.demo ? GOLD : "rgba(0,0,0,0.28)");
  } else {
    // portrait / near-square: logo, name, line, Visit
    const pad = W * 0.09;
    const s = Math.min(W * 0.5, H * 0.3);
    logoTile(g, c, (W - s) / 2, H * 0.1, s);
    const maxW = W - pad * 2;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    const nameS = fitFont(g, c.name, 800, W * 0.16, maxW);
    g.fillStyle = fg;
    const ny = H * 0.1 + s + nameS * 1.3;
    const nameLines = wrap(g, c.name, maxW, 2);
    nameLines.forEach((l, i) => g.fillText(l, W / 2, ny + i * nameS * 1.05));
    g.font = `500 ${Math.round(nameS * 0.55)}px ${FONT}`;
    g.fillStyle = sub;
    const ly = ny + (nameLines.length - 1) * nameS * 1.05 + nameS * 0.95;
    wrap(g, c.line, maxW, a < 0.5 ? 4 : 2).forEach((l, i) => g.fillText(l, W / 2, ly + i * nameS * 0.7));
    const pillH = Math.min(W * 0.16, H * 0.09);
    pill(g, "Visit ›", W / 2, H - pad - pillH / 2, pillH, pillFg, pillBg);
    tag(g, label, W - pad * 0.5, pad * 0.5, Math.max(14, W * 0.075), c.demo ? INK : fg, c.demo ? GOLD : "rgba(0,0,0,0.28)");
  }
}

function paintAdvertise(g: CanvasRenderingContext2D, W: number, H: number) {
  const grd = g.createLinearGradient(0, 0, W, H);
  grd.addColorStop(0, "#0c1118");
  grd.addColorStop(1, "#172231");
  g.fillStyle = grd;
  g.fillRect(0, 0, W, H);
  // gold frame line
  const fw = Math.max(2, Math.min(W, H) * 0.03);
  g.strokeStyle = GOLD;
  g.lineWidth = fw;
  g.strokeRect(fw, fw, W - 2 * fw, H - 2 * fw);
  const m = vibeMark();
  const a = W / H;
  if (a >= 1.25) {
    const pad = H * (a >= 2.2 ? 0.16 : 0.22);
    const s = H - pad * 2;
    if (m) g.drawImage(m, pad, pad, s, s);
    const tx = pad * 2 + s;
    const maxW = W - tx - pad * 2;
    const t = fitFont(g, "Advertise here", 800, H * (a > 5 ? 0.42 : 0.3), maxW * (a > 5 ? 0.62 : 0.95));
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.fillStyle = GOLD;
    g.fillText("Advertise here", tx, H * 0.52);
    g.font = `600 ${Math.round(t * 0.45)}px ${FONT}`;
    g.fillStyle = TEAL;
    g.fillText("Book this screen · Vibe Tribe", tx, H * 0.52 + t * 0.75);
    if (a > 5) {
      g.textAlign = "right";
      g.font = `700 ${Math.round(H * 0.2)}px ${FONT}`;
      g.fillStyle = CREAM;
      g.fillText("Your brand on every terrace", W - pad, H * 0.58);
    }
  } else {
    const s = Math.min(W * 0.5, H * 0.32);
    if (m) g.drawImage(m, (W - s) / 2, H * 0.12, s, s);
    g.textAlign = "center";
    const maxW = W * 0.84;
    const t = fitFont(g, "Advertise", 800, W * 0.2, maxW);
    g.fillStyle = GOLD;
    const y = H * 0.12 + s + t * 1.3;
    g.fillText("Advertise", W / 2, y);
    g.fillText("here", W / 2, y + t * 1.05);
    g.font = `600 ${Math.round(t * 0.5)}px ${FONT}`;
    g.fillStyle = TEAL;
    g.fillText("Book this screen", W / 2, y + t * 1.05 + t * 0.95);
  }
}

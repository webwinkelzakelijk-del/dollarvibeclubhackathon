/**
 * C-5 — THE SHARED SCREEN ATLAS: one 2048² Canvas2D texture holds every billboard card (brand, metric, launch
 * countdown, new neighbour, sponsor ad, "Advertise here", city cards), the vertical side banners, the frame tags
 * (LIVE / AD / NEW …), the frame's small mono labels and a digit strip the screen shader uses to draw live
 * countdowns on the GPU (no canvas redraw per second). Redrawn only when the data changes (rooms, sponsors, launches).
 *
 * Card rects live in a small float DataTexture (row 0 = uv rect, row 1 = flags) so a screen instance only carries
 * card ids. Brief palette only (p.8) + the brand's own colour as an accent bar.
 */
export const ATLAS = 2048;
/** card cell (2:1) */
export const CARD_W = 384;
export const CARD_H = 192;
const COLS = 5; // 5 x 384 = 1920; the 128 px column on the right holds the digit strip
const ROWS = 10; // 10 x 192 = 1920; the 128 px band at the bottom holds tags + labels
export const MAX_CARDS = 256; // card table width (cards + banners + tags + labels + digits)
const DIGIT_X = COLS * CARD_W;
const DIGIT_H = 160;
const TAG_Y = ROWS * CARD_H;
const TAG_W = 128;
const TAG_H = 32;
const LABEL_W = 256;
const LABEL_H = 32;

export const PAL = {
  canvas: "#10151D",
  outline: "#F4F1E9",
  signs: "#F2C06B",
  active: "#72C6BD",
  shadows: "#566675",
  shadowsLight: "#8C99A6", // Shadows, lighter (secondary text on screens)
} as const;

export type CardKind = "brand" | "metric" | "launch" | "neighbor" | "sponsor" | "advertise" | "city" | "banner";
export type CardAction = { kind: "brand"; slug: string } | { kind: "url"; url: string; slug?: string } | { kind: "pricing" } | null;

export type CardSpec =
  | { kind: "brand"; name: string; tagline: string; category: string; brand: string | null; logo: string | null; live: boolean }
  | { kind: "metric"; name: string; value: string; label: string; asOf: string; brand: string | null }
  | { kind: "launch"; name: string; title: string; brand: string | null }
  | { kind: "neighbor"; name: string; category: string; where: string; brand: string | null; logo: string | null }
  | { kind: "sponsor"; name: string; headline: string; brand: string | null; logo: string | null }
  | { kind: "advertise"; price: string }
  | { kind: "city"; title: string; line1: string; line2: string; accent: "teal" | "gold" }
  | { kind: "banner"; text: string; accent: "teal" | "gold" | "cream" };

export const TAGS = ["LIVE", "AD", "NEW", "LAUNCH", "VT", "TRIBE", "INFO", "HOT"] as const;
export type TagName = (typeof TAGS)[number];

/** fixed ids in the card table */
export const ID_DIGITS = 0; // 11 entries: 0-9 and ':'
export const ID_TAGS = 11; // TAGS.length entries
export const ID_LABELS = ID_TAGS + TAGS.length; // up to 24 labels
export const MAX_LABELS = 24;
export const ID_CARDS = ID_LABELS + MAX_LABELS; // cards + banners from here
export const MAX_CARD_CELLS = COLS * ROWS;

export type AtlasPlan = {
  cards: CardSpec[];
  labels: string[];
};

export type AtlasResult = {
  /** card table rows: [u0, v0, u1, v1] then flags [rotated, countdown, 0, 0], MAX_CARDS wide */
  table: Float32Array;
  /** card id of plan.cards[i] (or -1 when the atlas ran out of room) */
  cardIds: number[];
  labelIds: number[];
};

const fontFam = (v: string, fb: string) => {
  if (typeof document === "undefined") return fb;
  const f = (getComputedStyle(document.documentElement).getPropertyValue(v) || "").trim();
  return f ? `${f}, ${fb}` : fb;
};

function chamfer(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c: number) {
  g.beginPath();
  g.moveTo(x + c, y);
  g.lineTo(x + w, y);
  g.lineTo(x + w, y + h - c);
  g.lineTo(x + w - c, y + h);
  g.lineTo(x, y + h);
  g.lineTo(x, y + c);
  g.closePath();
}

/** fit text into maxW by shrinking the font (size in px); returns the size used */
function fitText(g: CanvasRenderingContext2D, text: string, font: (px: number) => string, px: number, maxW: number, min = 10): number {
  let s = px;
  g.font = font(s);
  while (s > min && g.measureText(text).width > maxW) {
    s -= 1;
    g.font = font(s);
  }
  return s;
}

function wrap(g: CanvasRenderingContext2D, text: string, maxW: number, lines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (g.measureText(next).width <= maxW) cur = next;
    else {
      if (cur) out.push(cur);
      cur = w;
      if (out.length === lines) break;
    }
  }
  if (out.length < lines && cur) out.push(cur);
  if (out.length > lines) out.length = lines;
  if (out.length === lines && words.join(" ") !== out.join(" ")) {
    let last = out[lines - 1];
    while (last.length > 1 && g.measureText(last + "…").width > maxW) last = last.slice(0, -1);
    out[lines - 1] = last + "…";
  }
  return out;
}

/** the brand colour, kept dark-safe (very dark brand colours fall back to Shadows so the bar still reads) */
function brandBar(c: string | null): string {
  if (!c || !/^#[0-9a-f]{6}$/i.test(c)) return PAL.active;
  const n = parseInt(c.slice(1), 16);
  const l = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  return l < 40 ? PAL.shadows : c;
}

function cardBase(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = PAL.canvas;
  g.fillRect(x, y, w, h);
  // fine Shadows grid (the screen's "pixel" texture)
  g.strokeStyle = "rgba(86,102,117,0.16)";
  g.lineWidth = 1;
  g.beginPath();
  for (let gx = x + 12; gx < x + w; gx += 24) {
    g.moveTo(gx + 0.5, y);
    g.lineTo(gx + 0.5, y + h);
  }
  for (let gy = y + 12; gy < y + h; gy += 24) {
    g.moveTo(x, gy + 0.5);
    g.lineTo(x + w, gy + 0.5);
  }
  g.stroke();
}

function chip(g: CanvasRenderingContext2D, mono: (px: number) => string, text: string, x: number, y: number, col: string, solid: boolean) {
  g.font = mono(13);
  const tw = g.measureText(text).width + 16;
  chamfer(g, x, y, tw, 20, 5);
  if (solid) {
    g.fillStyle = col;
    g.fill();
    g.fillStyle = PAL.canvas;
  } else {
    g.strokeStyle = col;
    g.lineWidth = 1.5;
    g.stroke();
    g.fillStyle = col;
  }
  g.textBaseline = "middle";
  g.fillText(text, x + 8, y + 10.5);
  return tw;
}

function drawLogo(g: CanvasRenderingContext2D, img: HTMLImageElement | undefined, x: number, y: number, s: number, fallback: string, col: string, sans: (px: number) => string) {
  chamfer(g, x, y, s, s, s * 0.14);
  g.fillStyle = "rgba(244,241,233,0.06)";
  g.fill();
  g.strokeStyle = "rgba(244,241,233,0.35)";
  g.lineWidth = 1.5;
  g.stroke();
  if (img && img.complete && img.naturalWidth > 0) {
    const pad = s * 0.12;
    g.drawImage(img, x + pad, y + pad, s - pad * 2, s - pad * 2);
  } else {
    g.fillStyle = col;
    g.font = sans(Math.round(s * 0.5));
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(fallback.slice(0, 1).toUpperCase(), x + s / 2, y + s / 2 + 2);
    g.textAlign = "left";
  }
}

function drawCard(g: CanvasRenderingContext2D, c: CardSpec, x: number, y: number, w: number, h: number, logos: Map<string, HTMLImageElement>, sans: (px: number) => string, mono: (px: number) => string) {
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  if (c.kind === "banner") {
    // vertical side banner: letters stacked top-to-bottom (the shader rotates the rect 90°)
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.fillStyle = PAL.canvas;
    g.fillRect(x, y, w, h);
    const col = c.accent === "gold" ? PAL.signs : c.accent === "teal" ? PAL.active : PAL.outline;
    g.strokeStyle = col;
    g.globalAlpha = 0.5;
    g.lineWidth = 2;
    g.strokeRect(x + 5, y + 5, w - 10, h - 10);
    g.globalAlpha = 1;
    const chars = [...c.text.toUpperCase()].slice(0, 14);
    const step = (w - 28) / Math.max(chars.length, 6);
    const fs = Math.min(h * 0.62, step * 0.95);
    g.font = mono(Math.round(fs));
    g.fillStyle = col;
    g.textAlign = "center";
    g.textBaseline = "middle";
    // after the shader's rotation canvas +x = banner down and canvas -y = banner right, so each letter is turned
    // -90° to stand upright on the banner (first letter at the top)
    chars.forEach((ch, i) => {
      g.save();
      g.translate(x + 14 + step * (i + 0.5), y + h / 2);
      g.rotate(-Math.PI / 2);
      g.fillText(ch, 0, 0);
      g.restore();
    });
    g.restore();
    return;
  }
  cardBase(g, x, y, w, h);
  const P = 16;
  if (c.kind === "brand") {
    const bar = brandBar(c.brand);
    g.fillStyle = bar;
    g.fillRect(x, y + h - 6, w, 6);
    g.fillStyle = PAL.shadowsLight;
    g.font = mono(12);
    g.fillText(`VT · ${c.category.toUpperCase()}`.slice(0, 34), x + P, y + 24);
    if (c.live) chip(g, mono, "● LIVE", x + w - 82, y + 10, PAL.active, false);
    const ls = 84;
    drawLogo(g, c.logo ? logos.get(c.logo) : undefined, x + P, y + 44, ls, c.name, bar, sans);
    const tx = x + P + ls + 16;
    const tw = w - (tx - x) - P;
    g.fillStyle = PAL.outline;
    fitText(g, c.name, sans, 40, tw, 18);
    g.fillText(c.name, tx, y + 82);
    g.fillStyle = PAL.shadowsLight;
    g.font = mono(13);
    wrap(g, c.tagline, tw, 3).forEach((l, i) => g.fillText(l, tx, y + 106 + i * 17));
  } else if (c.kind === "metric") {
    g.fillStyle = PAL.shadowsLight;
    g.font = mono(12);
    g.fillText(c.name.toUpperCase().slice(0, 30), x + P, y + 24);
    g.fillStyle = PAL.signs;
    fitText(g, c.value, sans, 86, w - P * 2, 30);
    g.fillText(c.value, x + P - 3, y + 112);
    g.fillStyle = PAL.outline;
    g.font = mono(16);
    g.fillText(c.label.toUpperCase().slice(0, 32), x + P, y + 142);
    g.fillStyle = PAL.shadowsLight;
    g.font = mono(11);
    g.fillText(`AS OF ${c.asOf}`, x + P, y + 166);
    g.fillStyle = brandBar(c.brand);
    g.fillRect(x + w - 70, y + 16, 54, 4);
  } else if (c.kind === "launch") {
    chip(g, mono, "LAUNCH", x + P, y + 12, PAL.signs, true);
    g.fillStyle = PAL.shadowsLight;
    g.font = mono(12);
    g.fillText(c.name.toUpperCase().slice(0, 24), x + P + 84, y + 27);
    g.fillStyle = PAL.outline;
    fitText(g, c.title, sans, 24, w - P * 2, 13);
    g.fillText(c.title, x + P, y + 62);
    // countdown area (uv y 0.38 .. 0.74): "LIVE NOW" sits here; the shader covers it with digits while counting down
    g.fillStyle = PAL.active;
    g.font = sans(46);
    g.fillText("LIVE NOW", x + P, y + 128);
    g.fillStyle = PAL.shadowsLight;
    g.font = mono(12);
    g.fillText("RSVP IN THE ROOM ›", x + P, y + 172);
  } else if (c.kind === "neighbor") {
    chip(g, mono, "NEW NEIGHBOR MOVED IN", x + P, y + 12, PAL.active, true);
    const ls = 70;
    drawLogo(g, c.logo ? logos.get(c.logo) : undefined, x + P, y + 50, ls, c.name, brandBar(c.brand), sans);
    const tx = x + P + ls + 14;
    g.fillStyle = PAL.outline;
    fitText(g, c.name, sans, 36, w - (tx - x) - P, 16);
    g.fillText(c.name, tx, y + 86);
    g.fillStyle = PAL.shadowsLight;
    g.font = mono(13);
    g.fillText(`${c.category} · ${c.where}`.toUpperCase().slice(0, 34), tx, y + 110);
    g.fillStyle = PAL.active;
    g.font = mono(12);
    g.fillText("SAY HI › TAP TO VISIT", x + P, y + 168);
  } else if (c.kind === "sponsor") {
    chip(g, mono, "AD · SPONSORED", x + P, y + 12, PAL.signs, true);
    const ls = 64;
    drawLogo(g, c.logo ? logos.get(c.logo) : undefined, x + w - P - ls, y + 12, ls, c.name, brandBar(c.brand), sans);
    g.fillStyle = PAL.signs;
    fitText(g, c.name, sans, 40, w - P * 3 - ls, 16);
    g.fillText(c.name, x + P, y + 96);
    g.fillStyle = PAL.outline;
    g.font = mono(13);
    wrap(g, c.headline, w - P * 2, 2).forEach((l, i) => g.fillText(l, x + P, y + 122 + i * 17));
    g.fillStyle = brandBar(c.brand);
    g.fillRect(x + P, y + h - 22, 60, 4);
    g.fillStyle = PAL.signs;
    g.font = mono(12);
    g.textAlign = "right";
    g.fillText("VISIT STORE ›", x + w - P, y + h - 16);
    g.textAlign = "left";
  } else if (c.kind === "advertise") {
    g.strokeStyle = PAL.signs;
    g.setLineDash([8, 6]);
    g.lineWidth = 2;
    chamfer(g, x + 10, y + 10, w - 20, h - 20, 14);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = PAL.signs;
    g.font = mono(13);
    g.fillText("THIS SCREEN IS AVAILABLE", x + P + 8, y + 44);
    fitText(g, "ADVERTISE HERE", sans, 44, w - P * 2 - 16, 18);
    g.fillText("ADVERTISE HERE", x + P + 8, y + 100);
    g.fillStyle = PAL.outline;
    g.font = mono(15);
    g.fillText(`${c.price} · SIMULATED`, x + P + 8, y + 132);
    g.fillStyle = PAL.signs;
    g.font = mono(12);
    g.fillText("TAP TO BOOK ›", x + P + 8, y + 162);
  } else if (c.kind === "city") {
    const col = c.accent === "gold" ? PAL.signs : PAL.active;
    g.fillStyle = col;
    g.fillRect(x + P, y + 18, 28, 4);
    g.fillRect(x + P, y + 26, 18, 4);
    g.fillStyle = PAL.outline;
    fitText(g, c.title, sans, 50, w - P * 2, 18);
    g.fillText(c.title, x + P, y + 92);
    g.fillStyle = col;
    g.font = mono(15);
    g.fillText(c.line1.toUpperCase().slice(0, 38), x + P, y + 126);
    g.fillStyle = PAL.shadowsLight;
    g.font = mono(12);
    g.fillText(c.line2.toUpperCase().slice(0, 44), x + P, y + 156);
  }
  // corner ticks (every card)
  g.strokeStyle = "rgba(244,241,233,0.5)";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x + w - 18, y + h - 8);
  g.lineTo(x + w - 8, y + h - 8);
  g.lineTo(x + w - 8, y + h - 18);
  g.stroke();
  g.restore();
}

/**
 * Draws the plan into `canvas` (2048²) and returns the card table. Logos must already be loaded (decoded)
 * into `logos` (keyed by data URI) or they draw as an initial.
 */
export function drawAtlas(canvas: HTMLCanvasElement, plan: AtlasPlan, logos: Map<string, HTMLImageElement>): AtlasResult {
  canvas.width = ATLAS;
  canvas.height = ATLAS;
  const table = new Float32Array(MAX_CARDS * 2 * 4);
  const cardIds: number[] = [];
  const labelIds: number[] = [];
  const g = canvas.getContext("2d");
  if (!g) return { table, cardIds: plan.cards.map(() => -1), labelIds: plan.labels.map(() => -1) };
  const sansF = fontFam("--font-holo-sans", "'Inter Tight', system-ui, sans-serif");
  const monoF = fontFam("--font-holo-mono", "'JetBrains Mono', ui-monospace, monospace");
  const sans = (px: number) => `700 ${px}px ${sansF}`;
  const mono = (px: number) => `500 ${px}px ${monoF}`;
  g.clearRect(0, 0, ATLAS, ATLAS);
  const put = (id: number, x: number, y: number, w: number, h: number, rot = 0, countdown = 0) => {
    const o = id * 4;
    // half-texel inset so mips / linear filtering never bleed the neighbour in
    table[o] = (x + 1) / ATLAS;
    table[o + 1] = (y + 1) / ATLAS;
    table[o + 2] = (x + w - 1) / ATLAS;
    table[o + 3] = (y + h - 1) / ATLAS;
    const f = (MAX_CARDS + id) * 4;
    table[f] = rot;
    table[f + 1] = countdown;
  };
  // digits 0-9 + ':' (white on transparent; the shader tints)
  g.fillStyle = "#FFFFFF";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `700 132px ${monoF}`;
  for (let i = 0; i < 11; i++) {
    const y = i * DIGIT_H;
    g.fillText(i === 10 ? ":" : String(i), DIGIT_X + 64, y + DIGIT_H / 2 + 6);
    put(ID_DIGITS + i, DIGIT_X, y, 128, DIGIT_H);
  }
  // tags: white text on transparent (the frame shader draws an accent plate with the text cut out)
  g.font = `700 21px ${monoF}`;
  TAGS.forEach((t, i) => {
    const x = i * TAG_W;
    g.fillText(t, x + TAG_W / 2, TAG_Y + TAG_H / 2 + 1);
    put(ID_TAGS + i, x, TAG_Y, TAG_W, TAG_H);
  });
  // labels (small mono, white; tinted in the shader)
  g.textAlign = "left";
  g.font = `500 18px ${monoF}`;
  for (let i = 0; i < Math.min(MAX_LABELS, plan.labels.length); i++) {
    const x = (i % 8) * LABEL_W;
    const y = TAG_Y + TAG_H + Math.floor(i / 8) * LABEL_H;
    g.fillText(plan.labels[i].toUpperCase().slice(0, 22), x + 4, y + LABEL_H / 2 + 1);
    put(ID_LABELS + i, x, y, LABEL_W, LABEL_H);
    labelIds.push(ID_LABELS + i);
  }
  for (let i = MAX_LABELS; i < plan.labels.length; i++) labelIds.push(-1);
  // cards: 2:1 cells; banners take half a cell (4:1, drawn as stacked letters, rotated by the shader)
  let cell = 0;
  let half: { x: number; y: number } | null = null;
  let next = ID_CARDS;
  for (const c of plan.cards) {
    if (next >= MAX_CARDS) {
      cardIds.push(-1);
      continue;
    }
    if (c.kind === "banner") {
      let x: number, y: number;
      if (half) {
        ({ x, y } = half);
        half = null;
      } else {
        if (cell >= MAX_CARD_CELLS) {
          cardIds.push(-1);
          continue;
        }
        x = (cell % COLS) * CARD_W;
        y = Math.floor(cell / COLS) * CARD_H;
        cell++;
        half = { x, y: y + CARD_H / 2 };
      }
      drawCard(g, c, x, y, CARD_W, CARD_H / 2, logos, sans, mono);
      put(next, x, y, CARD_W, CARD_H / 2, 1);
    } else {
      if (cell >= MAX_CARD_CELLS) {
        cardIds.push(-1);
        continue;
      }
      const x = (cell % COLS) * CARD_W;
      const y = Math.floor(cell / COLS) * CARD_H;
      cell++;
      drawCard(g, c, x, y, CARD_W, CARD_H, logos, sans, mono);
      put(next, x, y, CARD_W, CARD_H, 0, c.kind === "launch" ? 1 : 0);
    }
    cardIds.push(next++);
  }
  return { table, cardIds, labelIds };
}

/**
 * The boot screen's "screen content": a low-resolution 2D canvas in the classic BIOS/DOS boot
 * style (royal-blue field, cream text), later upscaled nearest-neighbour by the CRT shader.
 * Text is alpha-thresholded so glyphs get hard VGA pixels. Static parts are cached; draw()
 * only repaints when the state changed.
 */

export type BootContentState = {
  /** 0..1 shown on the bar */
  progress: number;
  /** boot log lines already printed (last may be partial while typing) */
  log: string[];
  /** show the "press enter" prompt (blink phase on/off) */
  prompt: boolean;
  promptOn: boolean;
  /** phone: tap wording */
  touch: boolean;
};

const BLUE_TOP = "#3A3BB0";
const BLUE_BOT = "#4446C0";
const CREAM = "#EDE6D6";
const CREAM_DIM = "rgba(237,230,214,0.72)";
export const BAR_BLOCKS = 20;

function cssFont(varName: string, fallback: string) {
  if (typeof document === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  return v ? `${v}, ${fallback}` : fallback;
}

export function bootFonts() {
  return {
    dos: cssFont("--font-holo-dos", "'VT323', 'Courier New', monospace"),
    serif: cssFont("--font-holo-serif", "'Playfair Display', Georgia, serif"),
  };
}

/** Wait (max `ms`) for the two boot fonts so the first paint is already right. */
export async function loadBootFonts(ms = 1500) {
  if (typeof document === "undefined" || !document.fonts) return;
  const f = bootFonts();
  const t = new Promise((r) => setTimeout(r, ms));
  await Promise.race([Promise.all([document.fonts.load(`20px ${f.dos}`), document.fonts.load(`900 60px ${f.serif}`)]).catch(() => {}), t]);
}

type Layout = {
  logX: number;
  logY: number;
  logLh: number;
  logSize: number;
  logLines: number;
  bar: { x: number; y: number; w: number; h: number };
  pctSize: number;
  promptSize: number;
  promptGap: number;
};

export class BootContent {
  readonly canvas: HTMLCanvasElement;
  readonly W: number;
  readonly H: number;
  private ctx: CanvasRenderingContext2D;
  private base: HTMLCanvasElement; // background + logo + static text, thresholded
  private scratch: HTMLCanvasElement;
  private sctx: CanvasRenderingContext2D;
  private fonts = bootFonts();
  private lastKey = "";
  private s: number; // layout scale
  /** portrait phone screen: stacked logo, wrapped title, full-width bar */
  readonly portrait: boolean;
  private L!: Layout;

  constructor(W: number, H: number) {
    this.W = W;
    this.H = H;
    this.portrait = H > W;
    // text scale: full size on wide screens, a little smaller on the 4:3 phone screen
    this.s = W >= 600 ? 1 : Math.max(0.86, W / 560);
    this.canvas = document.createElement("canvas");
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext("2d")!;
    this.base = document.createElement("canvas");
    this.base.width = W;
    this.base.height = H;
    this.scratch = document.createElement("canvas");
    this.scratch.width = W;
    this.scratch.height = H;
    this.sctx = this.scratch.getContext("2d", { willReadFrequently: true })!;
    this.paintBase();
  }

  /** Re-read fonts (after they load) and rebuild the static layer. */
  refreshFonts() {
    this.fonts = bootFonts();
    this.paintBase();
    this.lastKey = "";
  }

  /** Repaint if anything visible changed. Returns true when the canvas changed. */
  draw(st: BootContentState): boolean {
    const blocks = Math.round(st.progress * BAR_BLOCKS);
    const key = `${blocks}|${st.log.join("\n")}|${st.prompt ? (st.promptOn ? 1 : 0) : "-"}|${st.touch}`;
    if (key === this.lastKey) return false;
    this.lastKey = key;
    const { ctx, W } = this;
    ctx.drawImage(this.base, 0, 0);

    const L = this.L;
    // boot log, left-aligned in a column under the title lines
    let y = L.logY;
    this.crisp((c) => {
      c.font = `${L.logSize}px ${this.fonts.dos}`;
      c.fillStyle = CREAM_DIM;
      c.textBaseline = "top";
      st.log.slice(-L.logLines).forEach((line) => {
        c.fillText(line, L.logX, y);
        y += L.logLh;
      });
    });

    // segmented bar in a double-line frame
    const { x: bx, y: by, w: bw, h: bh } = L.bar;
    ctx.fillStyle = CREAM;
    ctx.fillRect(bx, by, bw, 1);
    ctx.fillRect(bx, by + bh - 1, bw, 1);
    ctx.fillRect(bx, by, 1, bh);
    ctx.fillRect(bx + bw - 1, by, 1, bh);
    ctx.fillRect(bx + 2, by + 2, bw - 4, 1);
    ctx.fillRect(bx + 2, by + bh - 3, bw - 4, 1);
    ctx.fillRect(bx + 2, by + 2, 1, bh - 4);
    ctx.fillRect(bx + bw - 3, by + 2, 1, bh - 4);
    const innerX = bx + 5;
    const innerW = bw - 10;
    const cell = innerW / BAR_BLOCKS;
    for (let i = 0; i < blocks; i++) {
      const x0 = Math.round(innerX + i * cell);
      const x1 = Math.round(innerX + (i + 1) * cell) - 2;
      ctx.fillRect(x0, by + 5, Math.max(1, x1 - x0), bh - 10);
    }

    // percentage under the bar (right) + prompt
    this.crisp((c) => {
      c.font = `${L.pctSize}px ${this.fonts.dos}`;
      c.fillStyle = CREAM;
      c.textBaseline = "top";
      c.textAlign = "right";
      c.fillText(`${String(Math.round(st.progress * 100)).padStart(3, " ")}%`, bx + bw, by + bh + 3);
      if (st.prompt && st.promptOn) {
        c.textAlign = "center";
        c.font = `${L.promptSize}px ${this.fonts.dos}`;
        const msg = st.touch ? "TAP TO START" : this.portrait ? "PRESS ENTER OR TAP" : "PRESS ENTER OR CLICK TO START";
        c.fillText(msg, W / 2, by + bh + L.promptGap);
      }
    });
    return true;
  }

  // ---------- internals ----------

  /** Draw with `fn` into scratch, threshold alpha (hard pixels), composite onto the canvas. */
  private crisp(fn: (c: CanvasRenderingContext2D) => void, target: CanvasRenderingContext2D = this.ctx) {
    const c = this.sctx;
    c.save();
    c.clearRect(0, 0, this.W, this.H);
    fn(c);
    c.restore();
    const img = c.getImageData(0, 0, this.W, this.H);
    const d = img.data;
    for (let i = 3; i < d.length; i += 4) d[i] = d[i] > 110 ? 255 : 0;
    c.putImageData(img, 0, 0);
    target.drawImage(this.scratch, 0, 0);
  }

  private paintBase() {
    const { W, H, s } = this;
    const b = this.base.getContext("2d")!;
    b.setTransform(1, 0, 0, 1, 0, 0);
    const g = b.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, BLUE_TOP);
    g.addColorStop(1, BLUE_BOT);
    b.fillStyle = g;
    b.fillRect(0, 0, W, H);
    if (this.portrait) return this.paintPortrait(b);
    this.L = {
      logX: Math.round(W / 2 - 150 * s),
      logY: Math.round(H * 0.555),
      logLh: Math.round(13 * s) + 1,
      logSize: Math.round(14 * s),
      logLines: 4,
      bar: { x: 0, y: Math.round(H * 0.74), w: Math.round(Math.min(W * 0.52, 300 * s + 40)), h: Math.round(26 * s) },
      pctSize: Math.round(16 * s),
      promptSize: Math.round(18 * s),
      promptGap: Math.round(20 * s),
    };
    this.L.bar.x = Math.round((W - this.L.bar.w) / 2);

    // ---- logo row: striped arch mark + italic serif wordmark
    // fit the logo row into 86% of the width
    b.font = `900 64px ${this.fonts.serif}`;
    const w64 = b.measureText("VIBE TRIBE").width;
    const fit = Math.min(s, (W * 0.86) / (w64 + 64 * 0.08 + 58 * 1.05 + 18));
    const markH = Math.round(58 * fit);
    const markW = Math.round(markH * 1.05);
    const wordSize = Math.round(64 * fit);
    b.font = `900 ${wordSize}px ${this.fonts.serif}`;
    const wordW = b.measureText("VIBE TRIBE").width;
    const gap = Math.round(18 * fit);
    const total = markW + gap + wordW + wordSize * 0.08;
    const x0 = Math.round((W - total) / 2);
    const top = Math.round(H * 0.12);
    this.stripedArch(b, x0, top + Math.round(4 * s), markW, markH);
    this.crisp((c) => {
      c.font = `900 ${wordSize}px ${this.fonts.serif}`;
      c.fillStyle = CREAM;
      c.textBaseline = "alphabetic";
      // synthetic oblique: skew around the baseline (80s corporate italic)
      const bx = x0 + markW + gap;
      const by = top + markH;
      c.setTransform(1, 0, -0.2, 1, by * 0.2, 0);
      c.fillText("VIBE TRIBE", bx, by);
    }, b);

    // ---- title lines + copyright
    this.crisp((c) => {
      c.fillStyle = CREAM;
      c.textAlign = "center";
      c.textBaseline = "top";
      c.font = `${Math.round(19 * s)}px ${this.fonts.dos}`;
      c.fillText("Vibe Tribe Business District, World Client", W / 2, Math.round(H * 0.395));
      c.fillText("Version 1.0", W / 2, Math.round(H * 0.395 + 18 * s));
      c.font = `${Math.round(16 * s)}px ${this.fonts.dos}`;
      c.fillText("Copyright (c) Vibe Tribe 2026. All Rights Reserved.", W / 2, H - Math.round(28 * s));
    }, b);
  }

  /** Portrait phone screen: mark above the wordmark, wrapped title, larger DOS text, full-width bar. */
  private paintPortrait(b: CanvasRenderingContext2D) {
    const { W, H } = this;
    const k = W / 300; // portrait content is ~300 px wide
    const markH = Math.round(70 * k);
    const markW = Math.round(markH * 1.05);
    const top = Math.round(H * 0.1);
    this.stripedArch(b, Math.round((W - markW) / 2), top, markW, markH);
    b.font = `900 64px ${this.fonts.serif}`;
    const w64 = b.measureText("VIBE TRIBE").width;
    const wordSize = Math.round(Math.min(56 * k, (64 * W * 0.86) / (w64 * 1.06)));
    const base = top + markH + Math.round(12 * k) + Math.round(wordSize * 0.78);
    this.crisp((c) => {
      c.font = `900 ${wordSize}px ${this.fonts.serif}`;
      c.fillStyle = CREAM;
      c.textAlign = "center";
      c.textBaseline = "alphabetic";
      c.setTransform(1, 0, -0.2, 1, base * 0.2, 0);
      c.fillText("VIBE TRIBE", W / 2, base);
    }, b);
    const titleY = base + Math.round(34 * k);
    const tSize = Math.round(20 * k);
    const tLh = Math.round(19 * k);
    this.crisp((c) => {
      c.fillStyle = CREAM;
      c.textAlign = "center";
      c.textBaseline = "top";
      c.font = `${tSize}px ${this.fonts.dos}`;
      c.fillText("Vibe Tribe Business District", W / 2, titleY);
      c.fillText("World Client", W / 2, titleY + tLh);
      c.fillText("Version 1.0", W / 2, titleY + tLh * 2);
      c.font = `${Math.round(16 * k)}px ${this.fonts.dos}`;
      c.fillText("Copyright (c) Vibe Tribe 2026.", W / 2, H - Math.round(44 * k));
      c.fillText("All Rights Reserved.", W / 2, H - Math.round(28 * k));
    }, b);
    const padX = Math.round(W * 0.07);
    const logY = titleY + tLh * 3 + Math.round(26 * k);
    const logLh = Math.round(15 * k);
    const barY = logY + logLh * 5 + Math.round(28 * k);
    this.L = {
      logX: padX,
      logY,
      logLh,
      logSize: Math.round(15 * k),
      logLines: 5,
      bar: { x: padX, y: barY, w: W - padX * 2, h: Math.round(30 * k) },
      pctSize: Math.round(17 * k),
      promptSize: Math.round(20 * k),
      promptGap: Math.round(34 * k),
    };
  }

  /** Our arch mark as horizontal stripes that thin out and step right toward the bottom. */
  private stripedArch(b: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
    const leg = w * 0.27;
    const r = w / 2;
    b.save();
    // arch silhouette
    const arch = new Path2D();
    arch.moveTo(x, y + h);
    arch.lineTo(x, y + r);
    arch.arc(x + r, y + r, r, Math.PI, 0);
    arch.lineTo(x + w, y + h);
    arch.lineTo(x + w - leg, y + h);
    arch.lineTo(x + w - leg, y + r);
    arch.arc(x + r, y + r, r - leg, 0, Math.PI, true);
    arch.lineTo(x + leg, y + h);
    arch.closePath();
    b.clip(arch);
    b.fillStyle = CREAM;
    const n = 9;
    let yy = y;
    for (let i = 0; i < n; i++) {
      const band = h / n;
      const thick = Math.max(1, Math.round(band * (0.86 - (i / n) * 0.5)));
      const step = Math.round((i / n) * w * 0.18);
      b.fillRect(Math.round(x - 2 + step), Math.round(yy), Math.round(w + 4), thick);
      yy += band;
    }
    b.restore();
  }
}

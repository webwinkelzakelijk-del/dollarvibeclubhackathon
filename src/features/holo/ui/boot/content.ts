/**
 * The boot screen's "screen content": a low-resolution 2D canvas the CRT shader upscales
 * nearest-neighbour. Brief palette only: Canvas #10151D field, cream #F4F1E9 text, teal #72C6BD
 * phosphor, gold #F2C06B for the ON AIR tag.
 *
 * The canvas is TRANSPARENT where the plotted district map (plot.ts, composited by the shader) should
 * show through; text sits on Canvas-coloured backing panels so it stays readable over the lines.
 * Text is alpha-thresholded (hard CRT pixels). draw() only repaints when the state changed.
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
  /** 0..1: the whole text layer fades out while the camera pushes through the glass */
  textAlpha: number;
};

const CANVAS = "#10151D";
const PANEL = "rgba(16,21,29,0.86)";
const CREAM = "#F4F1E9";
const CREAM_DIM = "rgba(244,241,233,0.72)";
const TEAL = "#72C6BD";
const GOLD = "#F2C06B";
const SHADOW = "#8593A1"; // Shadows, lightened for small text
export const BAR_BLOCKS = 24;

function cssFont(varName: string, fallback: string) {
  if (typeof document === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  return v ? `${v}, ${fallback}` : fallback;
}

export function bootFonts() {
  return {
    dos: cssFont("--font-holo-dos", "'VT323', 'Courier New', monospace"),
    sans: cssFont("--font-holo-sans", "'Inter Tight', system-ui, sans-serif"),
  };
}

/** Wait (max `ms`) for the boot fonts so the first paint is already right. */
export async function loadBootFonts(ms = 1500) {
  if (typeof document === "undefined" || !document.fonts) return;
  const f = bootFonts();
  const t = new Promise((r) => setTimeout(r, ms));
  await Promise.race([Promise.all([document.fonts.load(`20px ${f.dos}`), document.fonts.load(`800 40px ${f.sans}`)]).catch(() => {}), t]);
}

type Box = { x: number; y: number; w: number; h: number };
type Layout = {
  log: Box & { lh: number; size: number; lines: number };
  bar: Box;
  pct: { x: number; y: number; size: number; align: CanvasTextAlign };
  prompt: { x: number; y: number; size: number; maxW: number };
  /** ON AIR tag rect: the shader pulses it (no repaint) */
  air: Box;
  panels: Box[];
};

export class BootContent {
  readonly canvas: HTMLCanvasElement;
  readonly W: number;
  readonly H: number;
  private ctx: CanvasRenderingContext2D;
  private base: HTMLCanvasElement; // logo + static text + panels, thresholded, transparent elsewhere
  private fg: HTMLCanvasElement; // base + dynamic text
  private fctx: CanvasRenderingContext2D;
  private scratch: HTMLCanvasElement;
  private sctx: CanvasRenderingContext2D;
  private fonts = bootFonts();
  private lastKey = "";
  private lastFg = "";
  /** portrait phone screen: stacked header, full-width bar */
  readonly portrait: boolean;
  private L!: Layout;
  /** opaque fallback (no GL, no plot): paint the Canvas field under everything */
  solid = false;

  constructor(W: number, H: number) {
    this.W = W;
    this.H = H;
    this.portrait = H > W;
    const mk = () => {
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      return c;
    };
    this.canvas = mk();
    this.ctx = this.canvas.getContext("2d")!;
    this.base = mk();
    this.fg = mk();
    this.fctx = this.fg.getContext("2d")!;
    this.scratch = mk();
    this.sctx = this.scratch.getContext("2d", { willReadFrequently: true })!;
    this.paintBase();
  }

  /** ON AIR rect in content px (y from the top) for the shader pulse. */
  get airRect(): Box {
    return this.L.air;
  }

  refreshFonts() {
    this.fonts = bootFonts();
    this.paintBase();
    this.lastKey = "";
    this.lastFg = "";
  }

  /** Repaint if anything visible changed. Returns true when the canvas changed. */
  draw(st: BootContentState): boolean {
    const blocks = Math.round(st.progress * BAR_BLOCKS);
    const pct = Math.round(st.progress * 100);
    const fgKey = `${blocks}|${pct}|${st.log.join("\n")}|${st.prompt ? (st.promptOn ? 1 : 0) : "-"}|${st.touch}`;
    const a = Math.round(st.textAlpha * 12) / 12;
    const key = `${fgKey}|${a}|${this.solid}`;
    if (key === this.lastKey) return false;
    this.lastKey = key;
    if (fgKey !== this.lastFg) {
      this.lastFg = fgKey;
      this.paintFg(st, blocks, pct);
    }
    const { ctx, W, H } = this;
    ctx.clearRect(0, 0, W, H);
    if (this.solid) {
      ctx.fillStyle = CANVAS;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.globalAlpha = a;
    ctx.drawImage(this.fg, 0, 0);
    ctx.globalAlpha = 1;
    return true;
  }

  // ---------- internals ----------

  private paintFg(st: BootContentState, blocks: number, pct: number) {
    const c = this.fctx;
    const L = this.L;
    c.clearRect(0, 0, this.W, this.H);
    c.drawImage(this.base, 0, 0);
    // boot log
    this.crisp((s) => {
      s.font = `${L.log.size}px ${this.fonts.dos}`;
      s.textBaseline = "top";
      const lines = st.log.slice(-L.log.lines);
      lines.forEach((line, i) => {
        const ok = line.endsWith("OK");
        const last = i === lines.length - 1;
        s.fillStyle = last ? CREAM : CREAM_DIM;
        const body = ok ? line.slice(0, -2) : line;
        s.fillText(`> ${body}`, L.log.x, L.log.y + i * L.log.lh);
        if (ok) {
          s.fillStyle = TEAL;
          s.fillText("OK", L.log.x + s.measureText(`> ${body}`).width, L.log.y + i * L.log.lh);
        }
      });
    }, c);
    // segmented bar: teal cells in a cream hairline frame
    const { x: bx, y: by, w: bw, h: bh } = L.bar;
    c.fillStyle = "rgba(244,241,233,0.55)";
    c.fillRect(bx, by, bw, 1);
    c.fillRect(bx, by + bh - 1, bw, 1);
    c.fillRect(bx, by, 1, bh);
    c.fillRect(bx + bw - 1, by, 1, bh);
    const innerX = bx + 3;
    const innerW = bw - 6;
    const cell = innerW / BAR_BLOCKS;
    for (let i = 0; i < BAR_BLOCKS; i++) {
      const x0 = Math.round(innerX + i * cell);
      const x1 = Math.round(innerX + (i + 1) * cell) - 1;
      c.fillStyle = i < blocks ? TEAL : "rgba(86,102,117,0.35)";
      c.fillRect(x0, by + 3, Math.max(1, x1 - x0), bh - 6);
    }
    this.crisp((s) => {
      s.font = `${L.pct.size}px ${this.fonts.dos}`;
      s.fillStyle = CREAM;
      s.textBaseline = "top";
      s.textAlign = L.pct.align;
      s.fillText(`${String(pct).padStart(3, " ")}%`, L.pct.x, L.pct.y);
    }, c);
    // prompt on its own backing strip
    if (st.prompt && st.promptOn) {
      const msg = st.touch ? "TAP TO ENTER THE DISTRICT" : "PRESS ENTER OR CLICK TO ENTER THE DISTRICT";
      c.font = `${L.prompt.size}px ${this.fonts.dos}`;
      const tw = Math.min(L.prompt.maxW, c.measureText(msg).width);
      const pad = Math.round(L.prompt.size * 0.45);
      const ph = Math.round(L.prompt.size * 1.25);
      c.fillStyle = CANVAS;
      c.fillRect(Math.round(L.prompt.x - tw / 2 - pad), L.prompt.y - Math.round(ph * 0.12), Math.round(tw + pad * 2), ph);
      c.fillStyle = TEAL;
      c.fillRect(Math.round(L.prompt.x - tw / 2 - pad), L.prompt.y - Math.round(ph * 0.12), 2, ph);
      c.fillRect(Math.round(L.prompt.x + tw / 2 + pad) - 2, L.prompt.y - Math.round(ph * 0.12), 2, ph);
      this.crisp((s) => {
        s.font = `${L.prompt.size}px ${this.fonts.dos}`;
        s.fillStyle = CREAM;
        s.textAlign = "center";
        s.textBaseline = "top";
        s.fillText(msg, L.prompt.x, L.prompt.y, L.prompt.maxW);
      }, c);
    }
  }

  /** Draw with `fn` into scratch, threshold alpha (hard pixels), composite onto `target`. */
  private crisp(fn: (c: CanvasRenderingContext2D) => void, target: CanvasRenderingContext2D) {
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

  private panel(b: CanvasRenderingContext2D, r: Box) {
    b.fillStyle = PANEL;
    b.fillRect(r.x, r.y, r.w, r.h);
  }

  /** The brief's stacked-tile mark: two isometric tiles side by side under a third, as line art. */
  private tiles(b: CanvasRenderingContext2D, x: number, y: number, w: number, color: string, lw: number) {
    // unit outline from the brief cover (0..1 in x, 0..0.46 in y)
    const P = (u: number, v: number): [number, number] => [Math.round(x + u * w) + 0.5, Math.round(y + v * w) + 0.5];
    const outline = [P(0, 0.24), P(0.48, 0), P(1, 0.24), P(0.75, 0.38), P(0.5, 0.25), P(0.25, 0.38)];
    const inner = [P(0.24, 0.12), P(0.5, 0.25), P(0.74, 0.12)];
    b.save();
    b.strokeStyle = color;
    b.lineWidth = lw;
    b.lineJoin = "miter";
    b.beginPath();
    outline.forEach(([px, py], i) => (i ? b.lineTo(px, py) : b.moveTo(px, py)));
    b.closePath();
    inner.forEach(([px, py], i) => (i ? b.lineTo(px, py) : b.moveTo(px, py)));
    b.stroke();
    b.restore();
  }

  private paintBase() {
    const { W, H } = this;
    const b = this.base.getContext("2d")!;
    b.setTransform(1, 0, 0, 1, 0, 0);
    b.clearRect(0, 0, W, H);
    if (this.portrait) return this.paintPortrait(b);
    const s = Math.min(1, W / 640);
    const pad = Math.round(16 * s);

    // ---- header: mark + wordmark (top-left), ON AIR (top-right)
    const markW = Math.round(40 * s);
    const word = Math.round(24 * s);
    b.font = `800 ${word}px ${this.fonts.sans}`;
    const wordW = b.measureText("VIBE TRIBE").width + word * 0.12 * 9;
    const head: Box = { x: pad - 6, y: pad - 6, w: markW + 10 + wordW + 14, h: Math.round(54 * s) };
    this.panel(b, head);
    this.tiles(b, pad, pad + Math.round(4 * s), markW, CREAM, Math.max(1, Math.round(1.4 * s)));
    this.crisp((c) => {
      c.font = `800 ${word}px ${this.fonts.sans}`;
      c.fillStyle = CREAM;
      c.textBaseline = "top";
      c.letterSpacing = `${(word * 0.12).toFixed(1)}px`;
      c.fillText("VIBE TRIBE", pad + markW + 10, pad + 1);
      c.letterSpacing = "0px";
      c.font = `${Math.round(14 * s)}px ${this.fonts.dos}`;
      c.fillStyle = SHADOW;
      c.fillText("BUSINESS DISTRICT  //  WORLD CLIENT 2.0", pad + markW + 10, pad + word + Math.round(4 * s));
    }, b);

    const airSize = Math.round(16 * s);
    b.font = `${airSize}px ${this.fonts.dos}`;
    const airW = Math.round(b.measureText("ON AIR").width + airSize * 1.6);
    const air: Box = { x: W - pad - airW, y: pad, w: airW, h: Math.round(airSize * 1.2) };
    this.panel(b, { x: air.x - 6, y: air.y - 6, w: air.w + 12, h: air.h + Math.round(26 * s) });
    b.strokeStyle = GOLD;
    b.lineWidth = 1;
    b.strokeRect(air.x + 0.5, air.y + 0.5, air.w - 1, air.h - 1);
    b.fillStyle = GOLD;
    const dot = Math.round(airSize * 0.36);
    b.fillRect(air.x + Math.round(airSize * 0.4), air.y + Math.round((air.h - dot) / 2), dot, dot);
    this.crisp((c) => {
      c.font = `${airSize}px ${this.fonts.dos}`;
      c.fillStyle = GOLD;
      c.textBaseline = "middle";
      c.fillText("ON AIR", air.x + Math.round(airSize * 1.05), air.y + air.h / 2 + 1);
      c.font = `${Math.round(13 * s)}px ${this.fonts.dos}`;
      c.fillStyle = SHADOW;
      c.textAlign = "right";
      c.textBaseline = "top";
      c.fillText("CH 01  DISTRICT FEED", air.x + air.w, air.y + air.h + 3);
    }, b);

    // ---- bottom band: log (left), bar + % (right)
    const bandH = Math.round(70 * s);
    const band: Box = { x: pad - 6, y: H - pad - bandH, w: W - 2 * pad + 12, h: bandH + 6 };
    this.panel(b, band);
    b.fillStyle = "rgba(114,198,189,0.55)";
    b.fillRect(band.x, band.y, band.w, 1);
    const logSize = Math.round(14 * s);
    const barW = Math.round(Math.min(W * 0.38, 260 * s));
    this.L = {
      log: { x: pad, y: band.y + Math.round(8 * s), w: W - barW - 3 * pad, h: bandH, lh: logSize, size: logSize, lines: 4 },
      bar: { x: W - pad - barW, y: band.y + Math.round(30 * s), w: barW, h: Math.round(16 * s) },
      pct: { x: W - pad, y: band.y + Math.round(10 * s), size: Math.round(16 * s), align: "right" },
      prompt: { x: Math.round(W / 2), y: band.y - Math.round(34 * s), size: Math.round(17 * s), maxW: W - 2 * pad },
      air,
      panels: [head, band],
    };
    this.crisp((c) => {
      c.font = `${Math.round(13 * s)}px ${this.fonts.dos}`;
      c.fillStyle = SHADOW;
      c.textBaseline = "top";
      c.fillText("PLOTTING DISTRICT", this.L.bar.x, this.L.pct.y + 2);
    }, b);
  }

  /** Portrait phone screen: centred header, ON AIR under it, log + bar + prompt at the bottom. */
  private paintPortrait(b: CanvasRenderingContext2D) {
    const { W, H } = this;
    const k = W / 300;
    const pad = Math.round(14 * k);
    const markW = Math.round(36 * k);
    const word = Math.round(22 * k);
    b.font = `800 ${word}px ${this.fonts.sans}`;
    const wordW = b.measureText("VIBE TRIBE").width + word * 0.1 * 9;
    const rowW = markW + 8 + wordW;
    const x0 = Math.round((W - rowW) / 2);
    const head: Box = { x: pad - 6, y: pad - 6, w: W - 2 * pad + 12, h: Math.round(66 * k) };
    this.panel(b, head);
    this.tiles(b, x0, pad + Math.round(4 * k), markW, CREAM, Math.max(1, Math.round(1.3 * k)));
    this.crisp((c) => {
      c.font = `800 ${word}px ${this.fonts.sans}`;
      c.fillStyle = CREAM;
      c.textBaseline = "top";
      c.letterSpacing = `${(word * 0.1).toFixed(1)}px`;
      c.fillText("VIBE TRIBE", x0 + markW + 8, pad + 1);
      c.letterSpacing = "0px";
    }, b);
    const airSize = Math.round(15 * k);
    b.font = `${airSize}px ${this.fonts.dos}`;
    const airW = Math.round(b.measureText("ON AIR").width + airSize * 1.6);
    const airY = pad + word + Math.round(12 * k);
    const air: Box = { x: pad, y: airY, w: airW, h: Math.round(airSize * 1.2) };
    b.strokeStyle = GOLD;
    b.lineWidth = 1;
    b.strokeRect(air.x + 0.5, air.y + 0.5, air.w - 1, air.h - 1);
    b.fillStyle = GOLD;
    const dot = Math.round(airSize * 0.36);
    b.fillRect(air.x + Math.round(airSize * 0.4), air.y + Math.round((air.h - dot) / 2), dot, dot);
    this.crisp((c) => {
      c.font = `${airSize}px ${this.fonts.dos}`;
      c.fillStyle = GOLD;
      c.textBaseline = "middle";
      c.fillText("ON AIR", air.x + Math.round(airSize * 1.05), air.y + air.h / 2 + 1);
      c.font = `${Math.round(14 * k)}px ${this.fonts.dos}`;
      c.fillStyle = SHADOW;
      c.textAlign = "right";
      c.fillText("CH 01  DISTRICT FEED", W - pad, air.y + air.h / 2 + 1);
    }, b);

    const logSize = Math.round(15 * k);
    const lines = 4;
    const bandH = logSize * lines + Math.round(58 * k);
    const band: Box = { x: pad - 6, y: H - pad - bandH, w: W - 2 * pad + 12, h: bandH + 6 };
    this.panel(b, band);
    b.fillStyle = "rgba(114,198,189,0.55)";
    b.fillRect(band.x, band.y, band.w, 1);
    const barY = band.y + Math.round(10 * k) + logSize * lines + Math.round(10 * k);
    this.L = {
      log: { x: pad, y: band.y + Math.round(8 * k), w: W - 2 * pad, h: logSize * lines, lh: logSize, size: logSize, lines },
      bar: { x: pad, y: barY, w: W - 2 * pad - Math.round(46 * k), h: Math.round(16 * k) },
      pct: { x: W - pad, y: barY, size: Math.round(17 * k), align: "right" },
      prompt: { x: Math.round(W / 2), y: band.y - Math.round(34 * k), size: Math.round(18 * k), maxW: W - 2 * pad },
      air,
      panels: [head, band],
    };
  }
}

import * as THREE from "three";
import { drawScreen, type ScreenKind } from "./layouts";

/**
 * T-2 — two shared canvas atlases so every storefront in the mall uses the SAME sign material and
 * the SAME room-art material (=> the structure can merge all storefronts into a handful of draw calls).
 *
 *  SignAtlas: per brand one FASCIA slot (512 x 80: logo tile + bold name, brand colours),
 *             one BLADE slot (80 x 200: logo + vertical name) and one BADGE slot (SPONSORED / PREMIUM).
 *  ArtAtlas:  per room one 256 x 256 cell with the agent's room art (approved version thumbnail).
 * UV rects are [u0, v0, u1, v1] in texture space (flipY = true).
 */
export type Rect = [number, number, number, number];

const FONT = "'Geist', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif";

export function luma(hex: string): number {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}
export function mixHex(a: string, b: string, t: number): string {
  return "#" + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
}

/* ---------------------------------------------------------------- sign atlas */
const SW = 2048;
const FASCIA = { w: 512, h: 80 };
const BLADE = { w: 80, h: 200 };
const BADGE = { w: 256, h: 48 };
const CORNER = { w: 160, h: 160 };

type Alloc = { x: number; y: number; w: number; h: number };

/** Simple shelf packer on a growing canvas. */
class Shelf {
  rows: { y: number; h: number; x: number }[] = [];
  height = 0;
  constructor(private width: number) {}
  alloc(w: number, h: number): Alloc {
    let row = this.rows.find((r) => r.h === h && r.x + w <= this.width);
    if (!row) {
      row = { y: this.height, h, x: 0 };
      this.rows.push(row);
      this.height += h;
    }
    const a = { x: row.x, y: row.y, w, h };
    row.x += w;
    return a;
  }
}

/** Fascia styles as in the reference: brand panel, dark navy panel, white panel, illuminated light-box. */
export type SignStyle = "brand" | "navy" | "white" | "lightbox";
export type SignSpec = { key: string; name: string; primary: string; accent: string; logo?: string | null; style?: SignStyle };

export class SignAtlas {
  readonly canvas = document.createElement("canvas");
  readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  private shelf = new Shelf(SW);
  private slots = new Map<string, { fascia: Alloc; blade: Alloc; corner: Alloc }>();
  private badges = new Map<string, Alloc>();
  private specs = new Map<string, SignSpec>();
  private logos = new Map<string, HTMLImageElement>();
  onChange: () => void = () => {};

  constructor() {
    this.canvas.width = SW;
    this.canvas.height = 2048; // fixed: baked UVs never move (≈ 70 brands; then the last slot is reused)
    this.ctx = this.canvas.getContext("2d")!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.texture.generateMipmaps = true;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
  }

  /** true once more brands than fit were added (extra slots draw off-canvas and show blank). */
  full = false;
  private ensureHeight(h: number) {
    if (h > this.canvas.height) this.full = true;
  }

  private rect(a: Alloc): Rect {
    const H = this.canvas.height;
    return [a.x / SW, 1 - (a.y + a.h) / H, (a.x + a.w) / SW, 1 - a.y / H];
  }

  /** Fascia + blade rects for a brand (drawn once per key; logo arrives async). */
  sign(spec: SignSpec): { fascia: () => Rect; blade: () => Rect; corner: () => Rect } {
    let s = this.slots.get(spec.key);
    if (!s || JSON.stringify(this.specs.get(spec.key)) !== JSON.stringify(spec)) {
      s ??= { fascia: this.shelf.alloc(FASCIA.w, FASCIA.h), blade: this.shelf.alloc(BLADE.w, BLADE.h), corner: this.shelf.alloc(CORNER.w, CORNER.h) };
      this.ensureHeight(this.shelf.height);
      this.slots.set(spec.key, s);
      this.specs.set(spec.key, spec);
      this.draw(spec);
      if (spec.logo && !this.logos.has(spec.logo) && /^data:image\/(svg\+xml|png|webp);base64,/.test(spec.logo)) {
        const img = new Image();
        img.onload = () => {
          this.logos.set(spec.logo!, img);
          this.draw(spec);
          this.onChange();
        };
        img.src = spec.logo;
      }
    }
    const slot = s;
    // rects are functions: the canvas may grow (rows re-normalise) after more brands are added
    return { fascia: () => this.rect(slot.fascia), blade: () => this.rect(slot.blade), corner: () => this.rect(slot.corner) };
  }

  private screens = new Map<string, Alloc>();
  /** A wall screen (generic visuals: play button, dashboard bars, calendar grid, waveform, 25:00 timer). */
  screen(key: string, kind: ScreenKind, brand: string): Rect {
    let a = this.screens.get(key);
    if (!a) {
      a = this.shelf.alloc(256, 160);
      this.ensureHeight(this.shelf.height);
      this.screens.set(key, a);
      drawScreen(this.ctx, kind, a.x, a.y, a.w, a.h, brand);
      this.texture.needsUpdate = true;
    }
    return this.rect(a);
  }

  /** Small badge ("SPONSORED", "PREMIUM SPOT · AVAILABLE"). */
  badge(text: string, bg: string, fg: string): () => Rect {
    const key = `${text}|${bg}|${fg}`;
    let a = this.badges.get(key);
    if (!a) {
      a = this.shelf.alloc(BADGE.w, BADGE.h);
      this.ensureHeight(this.shelf.height);
      this.badges.set(key, a);
      const x = this.ctx;
      x.save();
      x.fillStyle = bg;
      roundRect(x, a.x + 2, a.y + 2, a.w - 4, a.h - 4, 10);
      x.fill();
      x.fillStyle = fg;
      x.textAlign = "center";
      x.textBaseline = "middle";
      fitFont(x, text, a.w - 20, 26, "800");
      x.fillText(text, a.x + a.w / 2, a.y + a.h / 2 + 1);
      x.restore();
      this.texture.needsUpdate = true;
    }
    const slot = a;
    return () => this.rect(slot);
  }


  /* ---------------- animated sign states + window slides (drawn once; the shader animates) ---------------- */
  private extras = new Map<string, { b: Alloc; c: Alloc; tickB: boolean; slides: Alloc[] }>();
  private panel(a: Alloc, spec: SignSpec, draw: (x: CanvasRenderingContext2D, ink: string) => void) {
    const x = this.ctx;
    const style = spec.style ?? "brand";
    const panel = style === "navy" ? "#141a24" : style === "white" ? "#f6f6f3" : style === "lightbox" ? mixHex(spec.primary, "#ffffff", 0.55) : spec.primary;
    const ink = style === "navy" ? "#ffffff" : style === "white" ? "#141a24" : style === "lightbox" ? mixHex(spec.primary, "#000000", 0.55) : luma(spec.primary) > 0.6 ? "#10151D" : "#FFFFFF";
    x.save();
    x.beginPath();
    x.rect(a.x, a.y, a.w, a.h);
    x.clip();
    const g = x.createLinearGradient(0, a.y, 0, a.y + a.h);
    g.addColorStop(0, mixHex(panel, "#ffffff", 0.1));
    g.addColorStop(1, mixHex(panel, "#000000", 0.12));
    x.fillStyle = g;
    x.fillRect(a.x, a.y, a.w, a.h);
    if (style === "navy" || style === "white") {
      x.fillStyle = spec.primary;
      x.fillRect(a.x, a.y + a.h - 6, a.w, 6);
    }
    draw(x, ink);
    x.restore();
  }
  /**
   * The sign's 2nd and 3rd states: B = tagline (double-width slot when long: the shader scrolls it like an
   * LED ticker), C = call to action / dated metric. Plus three window-screen slides (room art, logo + name,
   * call to action). Rects are fixed (the canvas never grows).
   */
  animated(spec: SignSpec, tagline: string, cta: string, artUrl: string | null) {
    let e = this.extras.get(spec.key);
    if (!e) {
      this.ctx.font = `700 38px ${FONT}`;
      const tickB = this.ctx.measureText(tagline).width > FASCIA.w - 40;
      e = {
        b: this.shelf.alloc(tickB ? FASCIA.w * 2 : FASCIA.w, FASCIA.h),
        c: this.shelf.alloc(FASCIA.w, FASCIA.h),
        tickB,
        slides: [this.shelf.alloc(192, 120), this.shelf.alloc(192, 120), this.shelf.alloc(192, 120)],
      };
      this.ensureHeight(this.shelf.height);
      this.extras.set(spec.key, e);
      const { b, c, slides } = e;
      this.panel(b, spec, (x, ink) => {
        x.fillStyle = ink;
        x.textBaseline = "middle";
        x.textAlign = tickB ? "left" : "center";
        x.font = `700 38px ${FONT}`;
        if (tickB) x.fillText(`${tagline}   •   ${tagline}`, b.x + 24, b.y + b.h / 2 + 1);
        else {
          fitFont(x, tagline, b.w - 40, 38, "700");
          x.fillText(tagline, b.x + b.w / 2, b.y + b.h / 2 + 1);
        }
      });
      this.panel(c, spec, (x, ink) => {
        x.fillStyle = ink;
        x.textBaseline = "middle";
        x.textAlign = "center";
        fitFont(x, cta, c.w - 60, 44, "800");
        x.fillText(cta, c.x + c.w / 2, c.y + c.h / 2 + 1);
      });
      // window slides: [0] room art, [1] logo tile + name, [2] call to action
      const [s0, s1, s2] = slides;
      this.panel(s0, { ...spec, style: "navy" }, () => {});
      this.panel(s1, spec, (x, ink) => {
        x.fillStyle = ink;
        x.textAlign = "center";
        x.textBaseline = "middle";
        fitFont(x, spec.name, s1.w - 20, 30, "800");
        x.fillText(spec.name, s1.x + s1.w / 2, s1.y + s1.h * 0.62);
        x.fillStyle = luma(spec.primary) > 0.6 ? "#10151D" : "#FFFFFF";
        x.beginPath();
        x.arc(s1.x + s1.w / 2, s1.y + 34, 22, 0, Math.PI * 2);
        x.fill();
        x.fillStyle = spec.primary;
        x.font = `800 26px ${FONT}`;
        x.fillText((spec.name.match(/[A-Za-z0-9]/)?.[0] ?? "*").toUpperCase(), s1.x + s1.w / 2, s1.y + 35);
      });
      this.panel(s2, { ...spec, style: "navy" }, (x) => {
        x.fillStyle = "#ffffff";
        x.textAlign = "center";
        x.textBaseline = "middle";
        fitFont(x, cta, s2.w - 20, 26, "800");
        x.fillText(cta, s2.x + s2.w / 2, s2.y + s2.h / 2 - 8);
        x.fillStyle = spec.primary;
        x.fillRect(s2.x + s2.w / 2 - 30, s2.y + s2.h - 26, 60, 6);
      });
      if (artUrl) {
        const img = new Image();
        img.decoding = "async";
        img.onload = () => {
          const k = Math.min(s0.w / img.naturalWidth, s0.h / img.naturalHeight) * 1.25;
          const w = img.naturalWidth * k;
          const h = img.naturalHeight * k;
          this.ctx.save();
          this.ctx.beginPath();
          this.ctx.rect(s0.x, s0.y, s0.w, s0.h);
          this.ctx.clip();
          this.ctx.drawImage(img, s0.x + (s0.w - w) / 2, s0.y + (s0.h - h) / 2 + 8, w, h);
          this.ctx.restore();
          this.texture.needsUpdate = true;
          this.onChange();
        };
        img.src = artUrl;
      }
      this.texture.needsUpdate = true;
    }
    return { b: this.rect(e.b), c: this.rect(e.c), tickB: e.tickB, slides: e.slides.map((a) => this.rect(a)) };
  }

  private draw(spec: SignSpec) {
    const s = this.slots.get(spec.key)!;
    const x = this.ctx;
    const logo = spec.logo ? this.logos.get(spec.logo) : undefined;
    const ink = luma(spec.primary) > 0.6 ? "#10151D" : "#FFFFFF";

    // ---- fascia (style varies like the reference): panel, logo tile left, big bold name
    const f = s.fascia;
    const style = spec.style ?? "brand";
    const panel = style === "navy" ? "#141a24" : style === "white" ? "#f6f6f3" : style === "lightbox" ? mixHex(spec.primary, "#ffffff", 0.55) : spec.primary;
    const fInk = style === "navy" ? "#ffffff" : style === "white" ? "#141a24" : style === "lightbox" ? mixHex(spec.primary, "#000000", 0.55) : ink;
    x.save();
    x.clearRect(f.x, f.y, f.w, f.h);
    const g = x.createLinearGradient(0, f.y, 0, f.y + f.h);
    g.addColorStop(0, mixHex(panel, "#ffffff", 0.1));
    g.addColorStop(1, mixHex(panel, "#000000", 0.12));
    x.fillStyle = g;
    x.fillRect(f.x, f.y, f.w, f.h);
    // frame line + brand accent stripe for the neutral styles
    x.strokeStyle = style === "white" ? "#d4d6d8" : "rgba(255,255,255,0.18)";
    x.lineWidth = 2;
    x.strokeRect(f.x + 1, f.y + 1, f.w - 2, f.h - 2);
    if (style === "navy" || style === "white") {
      x.fillStyle = spec.primary;
      x.fillRect(f.x, f.y + f.h - 6, f.w, 6);
    }
    const pad = 10;
    const tile = f.h - pad * 2;
    const tileBg = style === "brand" ? (luma(spec.primary) > 0.6 ? "#10151D" : "#FFFFFF") : spec.primary;
    x.fillStyle = tileBg;
    roundRect(x, f.x + pad, f.y + pad, tile, tile, 9);
    x.fill();
    if (logo) {
      x.save();
      roundRect(x, f.x + pad + 3, f.y + pad + 3, tile - 6, tile - 6, 7);
      x.clip();
      x.drawImage(logo, f.x + pad + 3, f.y + pad + 3, tile - 6, tile - 6);
      x.restore();
    } else {
      x.fillStyle = style === "brand" ? spec.primary : luma(spec.primary) > 0.6 ? "#10151D" : "#FFFFFF";
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.font = `800 ${Math.round(tile * 0.62)}px ${FONT}`;
      x.fillText((spec.name.match(/[A-Za-z0-9]/)?.[0] ?? "★").toUpperCase(), f.x + pad + tile / 2, f.y + pad + tile / 2 + 3);
    }
    x.fillStyle = fInk;
    x.textAlign = "left";
    x.textBaseline = "middle";
    const tx = f.x + pad + tile + 14;
    const maxW = f.w - (tx - f.x) - pad;
    fitFont(x, spec.name, maxW, 58, "800");
    x.fillText(spec.name, tx, f.y + f.h / 2 + 2);
    x.restore();

    // ---- blade: dark plate, logo disc, vertical name
    const b = s.blade;
    x.save();
    x.clearRect(b.x, b.y, b.w, b.h);
    x.fillStyle = "#10151D";
    x.fillRect(b.x, b.y, b.w, b.h);
    x.fillStyle = spec.primary;
    x.fillRect(b.x + 4, b.y + 4, b.w - 8, b.h - 8);
    x.fillStyle = luma(spec.primary) > 0.6 ? "#10151D" : "#FFFFFF";
    x.beginPath();
    x.arc(b.x + b.w / 2, b.y + 38, 27, 0, Math.PI * 2);
    x.fill();
    if (logo) x.drawImage(logo, b.x + b.w / 2 - 20, b.y + 18, 40, 40);
    else {
      x.fillStyle = spec.primary;
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.font = `800 32px ${FONT}`;
      x.fillText((spec.name.match(/[A-Za-z0-9]/)?.[0] ?? "★").toUpperCase(), b.x + b.w / 2, b.y + 40);
    }
    x.translate(b.x + b.w / 2, b.y + 74);
    x.rotate(Math.PI / 2);
    x.fillStyle = ink;
    x.textAlign = "left";
    x.textBaseline = "middle";
    fitFont(x, spec.name, b.h - 84, 30, "800");
    x.fillText(spec.name, 0, 2);
    x.restore();

    // ---- corner sign box face: brand square, logo disc, name (camera-facing, reads straight)
    const c = s.corner;
    x.save();
    x.clearRect(c.x, c.y, c.w, c.h);
    const cg = x.createLinearGradient(0, c.y, 0, c.y + c.h);
    cg.addColorStop(0, mixHex(spec.primary, "#ffffff", 0.1));
    cg.addColorStop(1, mixHex(spec.primary, "#000000", 0.2));
    x.fillStyle = cg;
    roundRect(x, c.x + 2, c.y + 2, c.w - 4, c.h - 4, 18);
    x.fill();
    x.fillStyle = luma(spec.primary) > 0.6 ? "#10151D" : "#FFFFFF";
    x.beginPath();
    x.arc(c.x + c.w / 2, c.y + 58, 38, 0, Math.PI * 2);
    x.fill();
    if (logo) x.drawImage(logo, c.x + c.w / 2 - 28, c.y + 30, 56, 56);
    else {
      x.fillStyle = spec.primary;
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.font = `800 46px ${FONT}`;
      x.fillText((spec.name.match(/[A-Za-z0-9]/)?.[0] ?? "★").toUpperCase(), c.x + c.w / 2, c.y + 60);
    }
    x.fillStyle = ink;
    x.textAlign = "center";
    x.textBaseline = "middle";
    fitFont(x, spec.name, c.w - 18, 30, "800");
    x.fillText(spec.name, c.x + c.w / 2, c.y + 126);
    x.restore();
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
  }
}

function fitFont(x: CanvasRenderingContext2D, text: string, maxW: number, size: number, weight: string) {
  let s = size;
  x.font = `${weight} ${s}px ${FONT}`;
  while (x.measureText(text).width > maxW && s > 14) {
    s -= 2;
    x.font = `${weight} ${s}px ${FONT}`;
  }
}
function roundRect(x: CanvasRenderingContext2D, px: number, py: number, w: number, h: number, r: number) {
  x.beginPath();
  x.roundRect(px, py, w, h, r);
}

/* ---------------------------------------------------------------- room-art atlas */
const AW = 1024; // 16 cells of 256 px: one per dressed brand store (render rules: <= 1024 for big surfaces)
const CELL = 256;

export class ArtAtlas {
  readonly canvas = document.createElement("canvas");
  readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  private cells = new Map<string, number>();
  private next = 0;
  onChange: () => void = () => {};

  constructor() {
    this.canvas.width = AW;
    this.canvas.height = AW;
    this.ctx = this.canvas.getContext("2d")!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
  }

  /** Cell for a room art URL (loads once); returns the cell rect, or null when the atlas is full. */
  cell(url: string): Rect | null {
    let i = this.cells.get(url);
    if (i === undefined) {
      if (this.next >= (AW / CELL) ** 2) return null;
      i = this.next++;
      this.cells.set(url, i);
      const cx = (i % (AW / CELL)) * CELL;
      const cy = Math.floor(i / (AW / CELL)) * CELL;
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        this.ctx.clearRect(cx, cy, CELL, CELL);
        this.ctx.drawImage(img, cx + 1, cy + 1, CELL - 2, CELL - 2);
        this.texture.needsUpdate = true;
        this.onChange();
      };
      img.src = url;
    }
    const cx = (i % (AW / CELL)) * CELL;
    const cy = Math.floor(i / (AW / CELL)) * CELL;
    return [(cx + 1) / AW, 1 - (cy + CELL - 1) / AW, (cx + CELL - 1) / AW, 1 - (cy + 1) / AW];
  }

  dispose() {
    this.texture.dispose();
  }
}

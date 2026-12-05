import * as THREE from "three";

/**
 * T-2 — two shared canvas atlases so every storefront in the mall uses the SAME sign material and
 * the SAME room-art material (=> the structure can merge all storefronts into a handful of draw calls).
 *
 *  SignAtlas: per brand one FASCIA slot (1024 x 128: logo tile + bold name, brand colours),
 *             one BLADE slot (128 x 320: logo + vertical name) and one BADGE slot (SPONSORED / PREMIUM).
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
const FASCIA = { w: 1024, h: 128 };
const BLADE = { w: 128, h: 320 };
const BADGE = { w: 256, h: 48 };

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

export type SignSpec = { key: string; name: string; primary: string; accent: string; logo?: string | null };

export class SignAtlas {
  readonly canvas = document.createElement("canvas");
  readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  private shelf = new Shelf(SW);
  private slots = new Map<string, { fascia: Alloc; blade: Alloc }>();
  private badges = new Map<string, Alloc>();
  private specs = new Map<string, SignSpec>();
  private logos = new Map<string, HTMLImageElement>();
  onChange: () => void = () => {};

  constructor() {
    this.canvas.width = SW;
    this.canvas.height = 1024;
    this.ctx = this.canvas.getContext("2d")!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.texture.generateMipmaps = true;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
  }

  private ensureHeight(h: number) {
    if (h <= this.canvas.height) return;
    const old = document.createElement("canvas");
    old.width = SW;
    old.height = this.canvas.height;
    old.getContext("2d")!.drawImage(this.canvas, 0, 0);
    let nh = this.canvas.height;
    while (nh < h) nh *= 2;
    this.canvas.height = nh;
    this.ctx = this.canvas.getContext("2d")!;
    this.ctx.drawImage(old, 0, 0);
    this.texture.dispose(); // re-upload at the new size
    this.texture.needsUpdate = true;
  }

  private rect(a: Alloc): Rect {
    const H = this.canvas.height;
    return [a.x / SW, 1 - (a.y + a.h) / H, (a.x + a.w) / SW, 1 - a.y / H];
  }

  /** Fascia + blade rects for a brand (drawn once per key; logo arrives async). */
  sign(spec: SignSpec): { fascia: () => Rect; blade: () => Rect } {
    let s = this.slots.get(spec.key);
    if (!s || JSON.stringify(this.specs.get(spec.key)) !== JSON.stringify(spec)) {
      s ??= { fascia: this.shelf.alloc(FASCIA.w, FASCIA.h), blade: this.shelf.alloc(BLADE.w, BLADE.h) };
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
    return { fascia: () => this.rect(slot.fascia), blade: () => this.rect(slot.blade) };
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
      fitFont(x, text, a.w - 24, 26, "800");
      x.fillText(text, a.x + a.w / 2, a.y + a.h / 2 + 1);
      x.restore();
      this.texture.needsUpdate = true;
    }
    const slot = a;
    return () => this.rect(slot);
  }

  private draw(spec: SignSpec) {
    const s = this.slots.get(spec.key)!;
    const x = this.ctx;
    const logo = spec.logo ? this.logos.get(spec.logo) : undefined;
    const ink = luma(spec.primary) > 0.6 ? "#10151D" : "#FFFFFF";

    // ---- fascia: brand panel, darker bottom lip, logo tile, bold name
    const f = s.fascia;
    x.save();
    x.clearRect(f.x, f.y, f.w, f.h);
    const g = x.createLinearGradient(0, f.y, 0, f.y + f.h);
    g.addColorStop(0, mixHex(spec.primary, "#ffffff", 0.12));
    g.addColorStop(1, mixHex(spec.primary, "#000000", 0.18));
    x.fillStyle = g;
    x.fillRect(f.x, f.y, f.w, f.h);
    x.fillStyle = mixHex(spec.primary, "#000000", 0.45);
    x.fillRect(f.x, f.y + f.h - 8, f.w, 8);
    x.fillStyle = spec.accent;
    x.fillRect(f.x, f.y + f.h - 10, f.w, 3);
    const pad = 16;
    const tile = f.h - pad * 2 - 6;
    x.fillStyle = luma(spec.primary) > 0.6 ? "#10151D" : "#FFFFFF";
    roundRect(x, f.x + pad, f.y + pad - 2, tile, tile, 14);
    x.fill();
    if (logo) {
      x.save();
      roundRect(x, f.x + pad + 4, f.y + pad + 2, tile - 8, tile - 8, 10);
      x.clip();
      x.drawImage(logo, f.x + pad + 4, f.y + pad + 2, tile - 8, tile - 8);
      x.restore();
    } else {
      x.fillStyle = spec.primary;
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.font = `800 ${Math.round(tile * 0.62)}px ${FONT}`;
      x.fillText((spec.name.match(/[A-Za-z0-9]/)?.[0] ?? "★").toUpperCase(), f.x + pad + tile / 2, f.y + pad - 2 + tile / 2 + 3);
    }
    x.fillStyle = ink;
    x.textAlign = "left";
    x.textBaseline = "middle";
    const tx = f.x + pad + tile + 22;
    const maxW = f.w - (tx - f.x) - pad;
    fitFont(x, spec.name, maxW, 74, "800");
    x.shadowColor = "rgba(0,0,0,0.25)";
    x.shadowOffsetY = 2;
    x.fillText(spec.name, tx, f.y + (f.h - 8) / 2 + 2);
    x.restore();

    // ---- blade: dark plate, logo disc, vertical name
    const b = s.blade;
    x.save();
    x.clearRect(b.x, b.y, b.w, b.h);
    x.fillStyle = "#10151D";
    x.fillRect(b.x, b.y, b.w, b.h);
    x.fillStyle = spec.primary;
    x.fillRect(b.x + 6, b.y + 6, b.w - 12, b.h - 12);
    x.fillStyle = luma(spec.primary) > 0.6 ? "#10151D" : "#FFFFFF";
    x.beginPath();
    x.arc(b.x + b.w / 2, b.y + 58, 40, 0, Math.PI * 2);
    x.fill();
    if (logo) x.drawImage(logo, b.x + b.w / 2 - 30, b.y + 28, 60, 60);
    else {
      x.fillStyle = spec.primary;
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.font = `800 48px ${FONT}`;
      x.fillText((spec.name.match(/[A-Za-z0-9]/)?.[0] ?? "★").toUpperCase(), b.x + b.w / 2, b.y + 60);
    }
    x.translate(b.x + b.w / 2, b.y + 110);
    x.rotate(Math.PI / 2);
    x.fillStyle = ink;
    x.textAlign = "left";
    x.textBaseline = "middle";
    fitFont(x, spec.name, b.h - 126, 46, "800");
    x.fillText(spec.name, 0, 2);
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
const AW = 2048;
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

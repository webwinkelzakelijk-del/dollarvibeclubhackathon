/**
 * R-2 — ONE canvas atlas (4 x 4 cells of 512 px) for every sign and media slot in a space, so all of them draw in
 * a single call. Cells are drawn with the brief palette: cream text, gold signs / prices, teal links, Canvas plates.
 * Images (uploaded media, YouTube thumbnails, the logo) load async and redraw their cell only.
 */
import * as THREE from "three";
import { BRIEF } from "@/features/holo/tokens";
import type { Media, Sign } from "./spec";

export const ATLAS_PX = 2048;
export const CELL = 512;
export const CELLS = 16;

export type CellContent =
  | { t: "sign"; sign: Sign; text: string; logo: string | null; brand: string }
  | { t: "media"; media: Media | undefined; name: string; brand: string; kind: string; downloads?: { title: string; url?: string }[] };

export type AtlasLoaders = { mediaUrl: (id: string) => string; ytThumb: (url: string) => string | null };

function fontFamily(kind: "mono" | "sans"): string {
  if (typeof document === "undefined") return kind === "mono" ? "monospace" : "sans-serif";
  const v = getComputedStyle(document.documentElement).getPropertyValue(kind === "mono" ? "--font-holo-mono" : "--font-holo-sans").trim();
  return v ? `${v}, ${kind === "mono" ? "ui-monospace, monospace" : "system-ui, sans-serif"}` : kind === "mono" ? "ui-monospace, monospace" : "system-ui, sans-serif";
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width > maxW && cur) {
      lines.push(cur);
      cur = w;
      if (lines.length === maxLines) break;
    } else cur = t;
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  if (lines.length === maxLines && words.join(" ") !== lines.join(" ")) lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, "…");
  return lines;
}

const imgCache = new Map<string, Promise<HTMLImageElement | null>>();
function loadImage(src: string): Promise<HTMLImageElement | null> {
  let p = imgCache.get(src);
  if (!p) {
    p = new Promise((res) => {
      const im = new Image();
      im.crossOrigin = "anonymous";
      im.decoding = "async";
      im.onload = () => res(im);
      im.onerror = () => res(null);
      im.src = src;
    });
    imgCache.set(src, p);
  }
  return p;
}

export class Atlas {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  private gen = 0;
  constructor(
    private loaders: AtlasLoaders,
    private onDirty: () => void,
  ) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = this.canvas.height = ATLAS_PX;
    this.ctx = this.canvas.getContext("2d")!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.texture.generateMipmaps = true;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
  }

  /** UV rect (u0, v0, u1, v1) of cell i holding a w:h plane (letterboxed into the 512 cell) */
  uvRect(i: number, aspect: number): [number, number, number, number] {
    const [x, y, w, h] = this.pxRect(i, aspect);
    return [x / ATLAS_PX, 1 - (y + h) / ATLAS_PX, (x + w) / ATLAS_PX, 1 - y / ATLAS_PX];
  }
  pxRect(i: number, aspect: number): [number, number, number, number] {
    const cx = (i % 4) * CELL;
    const cy = Math.floor(i / 4) * CELL;
    const pad = 4;
    const inner = CELL - pad * 2;
    const w = aspect >= 1 ? inner : inner * aspect;
    const h = aspect >= 1 ? inner / aspect : inner;
    return [cx + pad + (inner - w) / 2, cy + pad + (inner - h) / 2, w, h];
  }

  /** redraw every cell (spec changed); async images patch their cell when they arrive */
  draw(cells: { content: CellContent; aspect: number }[]): void {
    const g = ++this.gen;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, ATLAS_PX, ATLAS_PX);
    cells.forEach((c, i) => {
      if (i >= CELLS) return;
      const r = this.pxRect(i, c.aspect);
      this.drawCell(ctx, c.content, r, null);
      const src = this.imageFor(c.content);
      if (src)
        void loadImage(src).then((im) => {
          if (!im || g !== this.gen) return;
          ctx.clearRect(r[0] - 2, r[1] - 2, r[2] + 4, r[3] + 4);
          this.drawCell(ctx, c.content, r, im);
          this.texture.needsUpdate = true;
          this.onDirty();
        });
    });
    this.texture.needsUpdate = true;
  }

  private imageFor(c: CellContent): string | null {
    if (c.t === "sign") {
      if (c.sign.kind !== "logo") return null;
      if (c.sign.logoMedia) return this.loaders.mediaUrl(c.sign.logoMedia);
      return c.logo;
    }
    const m = c.media;
    if (!m) return null;
    if (m.kind === "image" && m.src) return /^sm_/.test(m.src) ? this.loaders.mediaUrl(m.src) : null;
    if (m.kind === "video" && m.src) return this.loaders.ytThumb(m.src);
    return null;
  }

  private drawCell(ctx: CanvasRenderingContext2D, c: CellContent, [x, y, w, h]: [number, number, number, number], im: HTMLImageElement | null): void {
    const mono = fontFamily("mono");
    const sans = fontFamily("sans");
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    if (c.t === "sign") {
      const col = c.sign.style === "gold" ? BRIEF.signs : c.sign.style === "neon" ? BRIEF.active : c.sign.style === "brand" ? c.brand : BRIEF.outline;
      if (im) {
        const s = Math.min(w / im.width, h / im.height) * 0.86;
        ctx.drawImage(im, x + (w - im.width * s) / 2, y + (h - im.height * s) / 2, im.width * s, im.height * s);
      } else {
        const text = (c.sign.text || c.text).toUpperCase();
        let size = h * 0.62;
        ctx.font = `800 ${size}px ${sans}`;
        while (ctx.measureText(text).width > w * 0.92 && size > 12) {
          size -= 2;
          ctx.font = `800 ${size}px ${sans}`;
        }
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        if (c.sign.style === "neon") {
          ctx.shadowColor = col;
          ctx.shadowBlur = size * 0.25;
        }
        ctx.fillStyle = col;
        ctx.fillText(text, x + w / 2, y + h / 2 + size * 0.04);
      }
      ctx.restore();
      return;
    }
    // media card
    ctx.fillStyle = "#0C1017";
    ctx.fillRect(x, y, w, h);
    const m = c.media;
    const u = Math.min(w, h);
    const padX = w * 0.07;
    if (im) {
      const s = Math.max(w / im.width, h / im.height);
      ctx.drawImage(im, x + (w - im.width * s) / 2, y + (h - im.height * s) / 2, im.width * s, im.height * s);
      if (m?.kind === "video") {
        ctx.fillStyle = "rgba(16,21,29,0.45)";
        ctx.fillRect(x, y, w, h);
      }
    }
    if (!m && c.kind === "downloads") {
      ctx.strokeStyle = BRIEF.signs;
      ctx.lineWidth = Math.max(2, u * 0.008);
      ctx.strokeRect(x + u * 0.03, y + u * 0.03, w - u * 0.06, h - u * 0.06);
      ctx.textAlign = "left";
      ctx.fillStyle = BRIEF.signs;
      ctx.font = `500 ${h * 0.12}px ${mono}`;
      ctx.fillText("↓ DOWNLOADS", x + padX, y + h * 0.22);
      const list = c.downloads?.length ? c.downloads : [{ title: "Files from " + c.name }];
      ctx.font = `600 ${h * 0.11}px ${sans}`;
      list.slice(0, 4).forEach((d, i) => {
        ctx.fillStyle = BRIEF.outline;
        ctx.fillText(`▸ ${d.title}`.slice(0, 34), x + padX, y + h * (0.42 + i * 0.16), w - padX * 2);
      });
      ctx.restore();
      return;
    }
    if (!m) {
      // idle screen: brand name on a faint grid
      ctx.strokeStyle = "rgba(114,198,189,0.14)";
      ctx.lineWidth = 1;
      for (let gx = x; gx < x + w; gx += u / 8) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
      for (let gy = y; gy < y + h; gy += u / 8) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + w, gy);
        ctx.stroke();
      }
      ctx.fillStyle = BRIEF.outline;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      let size = u * 0.16;
      ctx.font = `800 ${size}px ${sans}`;
      const t = c.name.toUpperCase();
      while (ctx.measureText(t).width > w * 0.84 && size > 10) {
        size -= 2;
        ctx.font = `800 ${size}px ${sans}`;
      }
      ctx.fillText(t, x + w / 2, y + h / 2);
      ctx.fillStyle = BRIEF.active;
      ctx.font = `500 ${u * 0.06}px ${mono}`;
      ctx.fillText("● LIVE", x + w / 2, y + h / 2 + size * 0.9);
      ctx.restore();
      return;
    }
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    if (m.kind === "image") {
      if (!im) {
        ctx.fillStyle = "#566675";
        ctx.font = `500 ${u * 0.07}px ${mono}`;
        ctx.fillText("IMAGE", x + padX, y + h / 2);
      }
      if (m.title) {
        ctx.fillStyle = "rgba(16,21,29,0.78)";
        ctx.fillRect(x, y + h - u * 0.16, w, u * 0.16);
        ctx.fillStyle = BRIEF.outline;
        ctx.font = `600 ${u * 0.07}px ${sans}`;
        ctx.fillText(m.title, x + padX, y + h - u * 0.055);
      }
    } else if (m.kind === "video") {
      // play button
      const r = u * 0.13;
      ctx.beginPath();
      ctx.arc(x + w / 2, y + h / 2, r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(16,21,29,0.7)";
      ctx.fill();
      ctx.lineWidth = Math.max(2, u * 0.012);
      ctx.strokeStyle = BRIEF.active;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + w / 2 - r * 0.32, y + h / 2 - r * 0.45);
      ctx.lineTo(x + w / 2 + r * 0.5, y + h / 2);
      ctx.lineTo(x + w / 2 - r * 0.32, y + h / 2 + r * 0.45);
      ctx.closePath();
      ctx.fillStyle = BRIEF.outline;
      ctx.fill();
      if (m.title) {
        ctx.fillStyle = BRIEF.outline;
        ctx.font = `600 ${u * 0.07}px ${sans}`;
        ctx.fillText(m.title, x + padX, y + h - u * 0.08, w - padX * 2);
      }
      ctx.fillStyle = BRIEF.active;
      ctx.font = `500 ${u * 0.05}px ${mono}`;
      ctx.fillText("▶ VIDEO", x + padX, y + u * 0.1);
    } else {
      const product = m.kind === "product";
      const download = m.kind === "download";
      ctx.strokeStyle = product || download ? BRIEF.signs : BRIEF.active;
      ctx.lineWidth = Math.max(2, u * 0.008);
      ctx.strokeRect(x + u * 0.03, y + u * 0.03, w - u * 0.06, h - u * 0.06);
      ctx.fillStyle = product || download ? BRIEF.signs : BRIEF.active;
      ctx.font = `500 ${u * 0.05}px ${mono}`;
      ctx.fillText(product ? "PRODUCT" : download ? "DOWNLOAD ↓" : "LINK ↗", x + padX, y + u * 0.13);
      ctx.fillStyle = BRIEF.outline;
      ctx.font = `700 ${u * 0.1}px ${sans}`;
      const tl = wrap(ctx, m.title || (product ? "Product" : download ? "File" : "Visit"), w - padX * 2, 2);
      tl.forEach((l, i) => ctx.fillText(l, x + padX, y + u * 0.28 + i * u * 0.115));
      let yy = y + u * 0.3 + tl.length * u * 0.115;
      if (m.body) {
        ctx.fillStyle = "#8593A1";
        ctx.font = `400 ${u * 0.055}px ${sans}`;
        for (const l of wrap(ctx, m.body, w - padX * 2, h / w > 0.8 ? 4 : 2)) {
          ctx.fillText(l, x + padX, yy);
          yy += u * 0.07;
        }
      }
      if (product && m.price) {
        ctx.fillStyle = BRIEF.signs;
        ctx.font = `800 ${u * 0.11}px ${sans}`;
        ctx.fillText(m.price, x + padX, y + h - u * 0.09);
      }
      if (m.url) {
        let host = "";
        try {
          host = new URL(m.url, "https://vibetribe.local").hostname.replace(/^www\./, "").replace("vibetribe.local", "");
        } catch {}
        ctx.fillStyle = BRIEF.active;
        ctx.font = `500 ${u * 0.05}px ${mono}`;
        ctx.textAlign = "right";
        ctx.fillText(product ? "BUY ↗" : download ? "GET ↓" : host, x + w - padX, y + h - u * 0.09);
      }
    }
    ctx.restore();
  }

  dispose(): void {
    this.gen++;
    this.texture.dispose();
  }
}

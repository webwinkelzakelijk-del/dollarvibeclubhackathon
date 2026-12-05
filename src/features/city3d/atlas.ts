import * as THREE from "three";
import type { DecalSlot } from "./building";

/**
 * Lane K — ONE canvas atlas for every building's holographic sign + logo.
 * Slot = 320 x 64 px: sign 256x64 (left), logo 64x64 (right). 6 slots per 2048-px row.
 */
const SLOT_W = 320;
const SLOT_H = 64;
const COLS = 6;
const W = SLOT_W * COLS; // 1920

export type AtlasEntry = { key: string; signText: string; led: string; logo: string | null };

export class DecalAtlas {
  readonly canvas: HTMLCanvasElement;
  readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  private rows = 1;
  private slots = new Map<string, number>();
  private font: string;
  onChange: () => void = () => {};

  constructor() {
    this.canvas = document.createElement("canvas");
    this.canvas.width = W;
    this.canvas.height = SLOT_H * 4;
    this.ctx = this.canvas.getContext("2d")!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.texture.generateMipmaps = true;
    const geist = typeof document !== "undefined" ? getComputedStyle(document.body).getPropertyValue("--font-geist-sans").trim() : "";
    this.font = `${geist ? geist + ", " : ""}Inter, ui-sans-serif, system-ui, sans-serif`;
  }

  /** (Re)draw every entry; returns UV rects per key. Canvas grows by rows as needed. */
  layout(entries: AtlasEntry[]): Map<string, DecalSlot> {
    const rows = Math.max(1, Math.ceil(entries.length / COLS));
    if (rows !== this.rows || this.canvas.height !== rows * SLOT_H) {
      this.rows = rows;
      this.canvas.height = rows * SLOT_H;
    }
    const c = this.ctx;
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.slots.clear();
    const out = new Map<string, DecalSlot>();
    entries.forEach((e, i) => {
      const x = (i % COLS) * SLOT_W;
      const y = Math.floor(i / COLS) * SLOT_H;
      this.slots.set(e.key, i);
      this.drawSign(x, y, e.signText, e.led);
      if (e.logo) this.drawLogo(x + 256, y, e.logo);
      const H = this.canvas.height;
      const rect = (px: number, py: number, w: number, h: number): [number, number, number, number] => [(px + 1) / W, 1 - (py + h - 1) / H, (px + w - 1) / W, 1 - (py + 1) / H];
      out.set(e.key, { sign: rect(x, y, 256, SLOT_H), logo: e.logo ? rect(x + 256, y, 64, 64) : null });
    });
    this.texture.needsUpdate = true;
    return out;
  }

  private drawSign(x: number, y: number, text: string, led: string) {
    const c = this.ctx;
    const r = 10;
    c.save();
    c.translate(x, y);
    // translucent holo panel + bright frame
    c.fillStyle = "rgba(10,16,26,0.82)";
    roundRect(c, 3, 3, 250, 58, r);
    c.fill();
    c.fillStyle = hexA(led, 0.28);
    roundRect(c, 3, 3, 250, 58, r);
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = led;
    roundRect(c, 3, 3, 250, 58, r);
    c.stroke();
    let size = 34;
    c.font = `700 ${size}px ${this.font}`;
    while (c.measureText(text).width > 228 && size > 14) {
      size -= 2;
      c.font = `700 ${size}px ${this.font}`;
    }
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.shadowColor = led;
    c.shadowBlur = 8;
    c.fillStyle = "#ffffff";
    c.fillText(text, 128, 34);
    c.restore();
  }

  private drawLogo(x: number, y: number, src: string) {
    const img = new Image();
    img.onload = () => {
      const c = this.ctx;
      c.save();
      c.fillStyle = "#ffffff";
      roundRect(c, x + 2, y + 2, 60, 60, 10);
      c.fill();
      const s = Math.min(52 / img.width, 52 / img.height);
      c.drawImage(img, x + 32 - (img.width * s) / 2, y + 32 - (img.height * s) / 2, img.width * s, img.height * s);
      c.restore();
      this.texture.needsUpdate = true;
      this.onChange();
    };
    img.src = src;
  }

  dispose() {
    this.texture.dispose();
  }
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
function hexA(hex: string, a: number) {
  const h = /^#?([0-9a-f]{6})$/i.exec(hex)?.[1] ?? "f2c06b";
  return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
}

/**
 * R-1 — the procedural BRAND SPACE: zones on a grid (S / M / L presets), every piece built in code (no models, no
 * downloads) and merged per material: ONE toon mesh (vertex colours), ONE glow mesh (teal strips, gold lights),
 * ONE LineSegments of cream creases, ONE atlas quad mesh (gold sign, logo, posters, floor labels, product plates;
 * one 1024 canvas), and one plane per screen slot (owner media / R-3 video textures). Outer walls carry a cutaway
 * attribute (see ./materials.ts). Also returns the navmesh (zone grid), zones, seats, screen slots and spots.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { NavGrid } from "./nav";
import { PRESETS } from "./spec";
import { PAL, makeAtlas, makeEdges, makeGlow, makeScreen, makeToon, type SpaceUniforms } from "./materials";
import type { BrandSpaceSpec, ScreenSource, SpaceSeat, SpaceSize, SpaceSlot, SpaceSpot, SpaceZone, ZoneKind } from "./types";

const mix = (a: THREE.Color, b: THREE.Color, t: number) => a.clone().lerp(b, t);
const C = {
  wall: mix(PAL.canvas, PAL.shadows, 0.5),
  wallPanel: mix(PAL.canvas, PAL.shadows, 0.66),
  wallDark: mix(PAL.canvas, PAL.shadows, 0.22),
  floor: mix(PAL.canvas, PAL.shadows, 0.34),
  floor2: mix(PAL.canvas, PAL.shadows, 0.27),
  trim: mix(PAL.canvas, PAL.shadows, 0.8),
  furn: mix(PAL.canvas, PAL.shadows, 0.46),
  furnDark: mix(PAL.canvas, PAL.shadows, 0.18),
  furnLight: mix(PAL.canvas, PAL.shadows, 0.85),
  cushion: mix(PAL.canvas, PAL.shadows, 0.62),
  paper: mix(PAL.shadows, PAL.outline, 0.3),
  leaf: mix(PAL.canvas, PAL.active, 0.42),
  leaf2: mix(PAL.canvas, PAL.active, 0.3),
  goldToon: mix(PAL.canvas, PAL.signs, 0.55),
  teal: PAL.active.clone().multiplyScalar(0.9),
  tealDim: PAL.active.clone().multiplyScalar(0.45),
  gold: PAL.signs.clone().multiplyScalar(0.92),
  screenOff: mix(PAL.active, PAL.canvas, 0.75),
};

export const WALL_H = 4.2;
const LABEL: Record<ZoneKind, string> = { lobby: "LOBBY", showcase: "SHOWCASE", meeting: "MEETING", lounge: "LOUNGE", stage: "STAGE" };

/* ------------------------------------------------------------------------------------------------ builder */
const NO_CUT: [number, number] = [0, 0];
class Builder {
  toon: THREE.BufferGeometry[] = [];
  glow: THREE.BufferGeometry[] = [];
  edges: THREE.BufferGeometry[] = [];
  /** current piece transform (freestanding items rotate around their own centre) */
  M = new THREE.Matrix4();
  cut: [number, number] = NO_CUT;
  edgeOn = true;

  add(g: THREE.BufferGeometry, col: THREE.Color, glow: boolean, smoothNormals = false) {
    const geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    for (const k of Object.keys(geo.attributes)) if (k !== "position" && k !== "normal") geo.deleteAttribute(k);
    geo.clearGroups();
    geo.applyMatrix4(this.M);
    if (smoothNormals || !geo.attributes.normal) geo.computeVertexNormals();
    const n = geo.attributes.position.count;
    const c = new Float32Array(n * 3);
    const cu = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      c[i * 3] = col.r;
      c[i * 3 + 1] = col.g;
      c[i * 3 + 2] = col.b;
      cu[i * 2] = this.cut[0];
      cu[i * 2 + 1] = this.cut[1];
    }
    geo.setAttribute("color", new THREE.BufferAttribute(c, 3));
    geo.setAttribute("aCut", new THREE.BufferAttribute(cu, 2));
    if (this.edgeOn && !glow) {
      const e = new THREE.EdgesGeometry(geo, 28);
      const m = e.attributes.position.count;
      const ec = new Float32Array(m * 2);
      for (let i = 0; i < m; i++) {
        ec[i * 2] = this.cut[0];
        ec[i * 2 + 1] = this.cut[1];
      }
      e.setAttribute("aCut", new THREE.BufferAttribute(ec, 2));
      this.edges.push(e);
    }
    geo.deleteAttribute("uv");
    (glow ? this.glow : this.toon).push(geo);
  }
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: THREE.Color, glow = false) {
    const g = new THREE.BoxGeometry(Math.abs(x1 - x0) || 1e-3, Math.abs(y1 - y0) || 1e-3, Math.abs(z1 - z0) || 1e-3);
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    this.add(g, col, glow);
  }
  private chamfer(w: number, h: number, c: number) {
    const s = new THREE.Shape();
    const x = w / 2;
    const y = h / 2;
    c = Math.min(c, w / 3, h / 3);
    s.moveTo(-x + c, -y);
    s.lineTo(x - c, -y);
    s.lineTo(x, -y + c);
    s.lineTo(x, y - c);
    s.lineTo(x - c, y);
    s.lineTo(-x + c, y);
    s.lineTo(-x, y - c);
    s.lineTo(-x, -y + c);
    s.closePath();
    return s;
  }
  /** chamfered slab lying on the floor: x, z range, y0..y0 + h */
  slabY(y0: number, h: number, x0: number, x1: number, z0: number, z1: number, c: number, col: THREE.Color, glow = false) {
    const g = new THREE.ExtrudeGeometry(this.chamfer(x1 - x0, z1 - z0, c), { depth: h, bevelEnabled: false, curveSegments: 1 });
    g.rotateX(-Math.PI / 2);
    g.translate((x0 + x1) / 2, y0, (z0 + z1) / 2);
    this.add(g, col, glow);
  }
  /** chamfered panel standing up, facing +z: x, y range, z0..z0 + depth */
  slabZ(z0: number, depth: number, x0: number, x1: number, y0: number, y1: number, c: number, col: THREE.Color, glow = false) {
    const g = new THREE.ExtrudeGeometry(this.chamfer(x1 - x0, y1 - y0, c), { depth, bevelEnabled: false, curveSegments: 1 });
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, z0);
    this.add(g, col, glow);
  }
  /** chamfered panel standing up, facing +x: z, y range, x0..x0 + depth */
  slabX(x0: number, depth: number, z0: number, z1: number, y0: number, y1: number, c: number, col: THREE.Color, glow = false) {
    const g = new THREE.ExtrudeGeometry(this.chamfer(z1 - z0, y1 - y0, c), { depth, bevelEnabled: false, curveSegments: 1 });
    g.rotateY(Math.PI / 2);
    g.translate(x0, (y0 + y1) / 2, (z0 + z1) / 2);
    this.add(g, col, glow);
  }
  cyl(x: number, y0: number, z: number, r0: number, r1: number, h: number, col: THREE.Color, seg = 8, glow = false) {
    const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1);
    g.translate(x, y0 + h / 2, z);
    this.add(g, col, glow, true);
  }
  ico(x: number, y: number, z: number, r: number, col: THREE.Color, sy = 1) {
    const g = new THREE.IcosahedronGeometry(r, 0);
    g.scale(1, sy, 1);
    g.translate(x, y, z);
    this.add(g, col, false, true);
  }
  /** run fn with pieces placed around (x, z) rotated by rotY (local origin = that point) */
  at(x: number, z: number, rotY: number, fn: () => void) {
    const prev = this.M.clone();
    this.M.multiply(new THREE.Matrix4().makeTranslation(x, 0, z)).multiply(new THREE.Matrix4().makeRotationY(rotY));
    fn();
    this.M.copy(prev);
  }
}

/* ------------------------------------------------------------------------------------------------ atlas */
type UvRect = [number, number, number, number]; // u0, v0, u1, v1
class Atlas {
  cv: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  pos: number[] = [];
  uv: number[] = [];
  mono: string;
  constructor() {
    this.cv = document.createElement("canvas");
    this.cv.width = 1024;
    this.cv.height = 1024;
    this.ctx = this.cv.getContext("2d")!;
    this.tex = new THREE.CanvasTexture(this.cv);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    this.mono = (getComputedStyle(document.documentElement).getPropertyValue("--font-holo-mono").trim() || "ui-monospace, monospace").replace(/;$/, "");
  }
  rect(x: number, y: number, w: number, h: number): UvRect {
    return [x / 1024, 1 - (y + h) / 1024, (x + w) / 1024, 1 - y / 1024];
  }
  fit(text: string, max: number, size: number, weight = 600) {
    const c = this.ctx;
    c.font = `${weight} ${size}px ${this.mono}`;
    while (c.measureText(text).width > max && size > 10) {
      size -= 2;
      c.font = `${weight} ${size}px ${this.mono}`;
    }
    return size;
  }
  /** text plate: dark chamfered card, hairline, text */
  plate(x: number, y: number, w: number, h: number, text: string, color: string, opts: { frame?: string; bg?: string; size?: number; sub?: string } = {}) {
    const c = this.ctx;
    const k = Math.min(18, h / 4);
    c.save();
    c.beginPath();
    c.moveTo(x + k, y);
    c.lineTo(x + w, y);
    c.lineTo(x + w, y + h - k);
    c.lineTo(x + w - k, y + h);
    c.lineTo(x, y + h);
    c.lineTo(x, y + k);
    c.closePath();
    if (opts.bg !== "none") {
      c.fillStyle = opts.bg ?? "#0C1017";
      c.fill();
    }
    if (opts.frame) {
      c.strokeStyle = opts.frame;
      c.lineWidth = 3;
      c.stroke();
    }
    c.fillStyle = color;
    c.textAlign = "center";
    c.textBaseline = "middle";
    const sz = this.fit(text, w - 40, opts.size ?? Math.floor(h * 0.5));
    c.font = `600 ${sz}px ${this.mono}`;
    c.fillText(text, x + w / 2, y + h / 2 - (opts.sub ? h * 0.12 : 0));
    if (opts.sub) {
      const s2 = this.fit(opts.sub, w - 40, Math.floor(h * 0.2), 500);
      c.font = `500 ${s2}px ${this.mono}`;
      c.fillStyle = "#566675";
      c.fillText(opts.sub, x + w / 2, y + h * 0.76);
    }
    c.restore();
  }
  /** a quad facing `heading` (0 = +z) centred at (x, y, z), or lying on the floor (floor = true) */
  quad(x: number, y: number, z: number, w: number, h: number, heading: number, uv: UvRect, floor = false) {
    const cs = Math.cos(heading);
    const sn = Math.sin(heading);
    // right vector of a quad facing (sin h, 0, cos h): (cos h, 0, -sin h)
    const rx = cs;
    const rz = -sn;
    const P = (u: number, v: number): [number, number, number] =>
      floor ? [x + rx * u + sn * -v, y, z + rz * u + cs * -v] : [x + rx * u, y + v, z + rz * u];
    const a = P(-w / 2, -h / 2);
    const b = P(w / 2, -h / 2);
    const c = P(w / 2, h / 2);
    const d = P(-w / 2, h / 2);
    this.pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    const [u0, v0, u1, v1] = uv;
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  }
}

/* ------------------------------------------------------------------------------------------------ space */
export type BuiltSpace = {
  group: THREE.Group;
  size: SpaceSize;
  width: number;
  depth: number;
  nav: NavGrid;
  zones: SpaceZone[];
  seats: SpaceSeat[];
  slots: SpaceSlot[];
  spots: SpaceSpot[];
  spawn: { x: number; z: number; heading: number };
  /** the entrance door (space-local), for the push-through */
  door: THREE.Vector3;
  setScreenSource: (slotId: string, src: ScreenSource, opts?: { label?: string; mirror?: boolean }) => void;
  /** a video screen is live (keep rendering) */
  liveVideo: () => boolean;
  setTier: (t: number) => void;
  dispose: () => void;
};

export function buildSpace(spec: BrandSpaceSpec, size: SpaceSize, u: SpaceUniforms, tier: number, fallbackArt?: string): BuiltSpace {
  const preset = PRESETS[size];
  const Z = preset.zone;
  const W = preset.cols * Z;
  const D = preset.rows * Z;
  const X0 = -W / 2;
  const Z0 = -D / 2;
  const b = new Builder();
  const at = new Atlas();
  const nav = new NavGrid(X0, Z0, X0 + W, Z0 + D, 0.5);
  const zones: SpaceZone[] = [];
  const seats: SpaceSeat[] = [];
  const slots: SpaceSlot[] = [];
  const spots: SpaceSpot[] = [];
  let s = spec.seed || 7;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const hexOr = (h: string | undefined, d: string) => new THREE.Color(h && /^#[0-9a-f]{6}$/i.test(h) ? h : d);
  const brand = mix(hexOr(spec.colors?.primary, "#566675"), PAL.canvas, 0.5);
  const brand2 = mix(mix(hexOr(spec.colors?.accent, "#F4F1E9"), PAL.shadows, 0.5), PAL.canvas, 0.35);
  const floorA = spec.colors?.floor ? mix(hexOr(spec.colors.floor, "#566675"), PAL.canvas, 0.6) : C.floor;
  const floorB = spec.colors?.floor ? mix(floorA, PAL.canvas, 0.2) : C.floor2;
  const strip = spec.colors?.strip ? mix(hexOr(spec.colors.strip, "#72C6BD"), PAL.active, 0.5).multiplyScalar(0.9) : C.teal;

  /* ---------- atlas regions */
  const ctx = at.ctx;
  ctx.clearRect(0, 0, 1024, 1024);
  const sign = (spec.sign ?? spec.name ?? "BRAND").toUpperCase().slice(0, 24);
  at.plate(8, 8, 1008, 144, sign, "#F2C06B", { frame: "#F2C06B", size: 84 });
  const UV_SIGN = at.rect(8, 8, 1008, 144);
  // logo (painted when it loads) on a dark chamfered square with a gold hairline
  at.plate(8, 168, 240, 240, "", "#F2C06B", { frame: "#F2C06B" });
  const UV_LOGO = at.rect(8, 168, 240, 240);
  const posters = (spec.posters?.length ? spec.posters : [{ title: spec.name ?? "" }, { title: "NEW" }, { title: "VIBE TRIBE" }, { title: "SINCE 2026" }]).slice(0, 4);
  const UV_POSTER: UvRect[] = [];
  for (let i = 0; i < 4; i++) {
    const x = 264 + (i % 3) * 252;
    const y = i < 3 ? 168 : 712;
    const p = posters[i % posters.length];
    // poster: brand band + title
    ctx.fillStyle = "#0C1017";
    ctx.fillRect(x, y, 240, 240);
    ctx.fillStyle = i % 2 ? "#566675" : `#${brand.clone().multiplyScalar(1.4).getHexString()}`;
    ctx.fillRect(x + 14, y + 14, 212, 120);
    ctx.strokeStyle = i % 2 ? "#72C6BD" : "#F2C06B";
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 4, y + 4, 232, 232);
    // stacked tiles motif
    ctx.fillStyle = "#F4F1E9";
    for (let k = 0; k < 3; k++) ctx.fillRect(x + 40 + k * 26, y + 96 - k * 22, 46, 14);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const t = (p?.title || "").toUpperCase().slice(0, 18);
    const sz = at.fit(t, 210, 30);
    ctx.font = `600 ${sz}px ${at.mono}`;
    ctx.fillStyle = "#F4F1E9";
    ctx.fillText(t, x + 120, y + 172);
    ctx.font = `500 16px ${at.mono}`;
    ctx.fillStyle = "#566675";
    ctx.fillText(`${String(i + 1).padStart(2, "0")} / ${(spec.name ?? "").toUpperCase().slice(0, 14)}`, x + 120, y + 210);
    UV_POSTER.push(at.rect(x, y, 240, 240));
  }
  const UV_LABEL = {} as Record<ZoneKind | "entrance", UvRect>;
  (["lobby", "showcase", "meeting", "lounge", "stage", "entrance"] as const).forEach((k, i) => {
    const x = (i % 2) * 512 + 8;
    const y = 424 + Math.floor(i / 2) * 92;
    ctx.save();
    ctx.globalAlpha = 0.9;
    at.plate(x, y, 496, 80, k === "entrance" ? "ENTRANCE" : LABEL[k], "#566675", { bg: "none", size: 46 });
    ctx.restore();
    UV_LABEL[k] = at.rect(x, y, 496, 80);
  });
  const products = (spec.products?.length ? spec.products : [{ id: "p", title: spec.name ?? "Product" }]).slice(0, 8);
  const UV_PROD: UvRect[] = [];
  products.forEach((p, i) => {
    // first four under the posters, the rest beside poster 4
    const xx = i < 4 ? 8 + i * 254 : 520 + ((i - 4) % 2) * 252;
    const yyy = i < 4 ? 954 : 712 + Math.floor((i - 4) / 2) * 66;
    at.plate(xx, yyy, 240, 60, p.title.toUpperCase().slice(0, 20), "#F4F1E9", { frame: "#72C6BD", size: 22, sub: p.price });
    UV_PROD.push(at.rect(xx, yyy, 240, 60));
  });

  /* ---------- base + floor tiles + zone labels */
  b.edgeOn = false;
  b.box(X0 - 0.4, -0.5, Z0 - 0.4, X0 + W + 0.4, -0.02, Z0 + D + 0.4, C.wallDark);
  b.edgeOn = true;
  // zone kinds: the preset's slots, optionally reassigned by spec.zones (lobby stays where the entrance is)
  const order = preset.slots.map((sl) => sl.kind);
  if (spec.zones?.length) {
    const want = spec.zones.filter((k) => k !== "lobby");
    let wi = 0;
    for (let i = 0; i < order.length; i++) if (order[i] !== "lobby" && wi < want.length) order[i] = want[wi++];
  }
  const count: Partial<Record<ZoneKind, number>> = {};
  let lobby: SpaceZone | null = null;
  preset.slots.forEach((sl, i) => {
    const kind = order[i];
    const n = (count[kind] = (count[kind] ?? 0) + 1);
    const z: SpaceZone = {
      id: n > 1 ? `${kind}-${n}` : kind,
      kind,
      label: n > 1 ? `${LABEL[kind]} ${String.fromCharCode(64 + n)}` : LABEL[kind],
      x0: X0 + sl.c * Z,
      z0: Z0 + sl.r * Z,
      x1: X0 + (sl.c + (sl.w ?? 1)) * Z,
      z1: Z0 + (sl.r + 1) * Z,
    };
    if (kind === "lobby" && !lobby) lobby = z;
    zones.push(z);
    const tile = kind === "lobby" ? mix(floorA, brand, 0.1) : (sl.c + sl.r) % 2 ? floorA : floorB;
    b.slabY(-0.12, 0.12, z.x0 + 0.04, z.x1 - 0.04, z.z0 + 0.04, z.z1 - 0.04, 0.4, tile);
    // inset teal hairline around the zone (floor light)
    const ins = 0.35;
    b.edgeOn = false;
    b.box(z.x0 + ins, 0, z.z0 + ins, z.x1 - ins, 0.012, z.z0 + ins + 0.05, C.tealDim, true);
    b.box(z.x0 + ins, 0, z.z1 - ins - 0.05, z.x1 - ins, 0.012, z.z1 - ins, C.tealDim, true);
    b.box(z.x0 + ins, 0, z.z0 + ins, z.x0 + ins + 0.05, 0.012, z.z1 - ins, C.tealDim, true);
    b.box(z.x1 - ins - 0.05, 0, z.z0 + ins, z.x1 - ins, 0.012, z.z1 - ins, C.tealDim, true);
    b.edgeOn = true;
    at.quad(z.x0 + 1.75, 0.02, z.z1 - 0.75, 2.6, 0.42, 0, UV_LABEL[kind], true);
  });
  const L = lobby as SpaceZone | null;
  const doorX = L ? (L.x0 + L.x1) / 2 : 0;

  /* ---------- outer walls (cutaway: aCut = inward normal) */
  const WT = 0.35;
  const wallSide = (axis: "x" | "z", sgn: 1 | -1) => {
    // inward normal
    b.cut = axis === "z" ? [0, -sgn] : [-sgn, 0];
    const len = axis === "z" ? W : D;
    const o = axis === "z" ? X0 : Z0;
    const fixed = axis === "z" ? (sgn > 0 ? Z0 + D : Z0) : sgn > 0 ? X0 + W : X0;
    const inner = fixed;
    const outer = fixed + sgn * WT;
    const seg = (a: number, c: number, y0: number, y1: number, col: THREE.Color, depthIn = 0, glow = false) => {
      if (axis === "z") b.box(a, y0, Math.min(inner - sgn * depthIn, outer), c, y1, Math.max(inner - sgn * depthIn, outer), col, glow);
      else b.box(Math.min(inner - sgn * depthIn, outer), y0, a, Math.max(inner - sgn * depthIn, outer), y1, c, col, glow);
    };
    const gap = axis === "z" && sgn > 0 ? [doorX - 1.3, doorX + 1.3] : null;
    const runs: Array<[number, number]> = gap ? [[o - WT, gap[0]], [gap[1], o + len + WT]] : [[o - WT, o + len + WT]];
    for (const [a, c] of runs) {
      seg(a, c, 0, WALL_H, C.wall);
      // skirting, cornice, teal strip under the cornice
      seg(a, c, 0, 0.4, C.wallDark, 0.12);
      seg(a, c, WALL_H - 0.5, WALL_H - 0.15, C.trim, 0.3);
      b.edgeOn = false;
      seg(a + 0.05, c - 0.05, WALL_H - 0.58, WALL_H - 0.5, strip, 0.26, true);
      b.edgeOn = true;
      // panels every zone width
      const step = Z / 3;
      for (let p = a + 0.4; p + step - 0.3 <= c; p += step) seg(p, p + step - 0.3, 0.8, WALL_H - 0.85, C.wallPanel, 0.06);
    }
    if (gap) {
      // lintel + door frame + teal header strip + gold handle on the leaves
      seg(gap[0], gap[1], 3.0, WALL_H, C.wall);
      seg(gap[0] - 0.2, gap[0], 0, 3.0, C.trim, 0.12);
      seg(gap[1], gap[1] + 0.2, 0, 3.0, C.trim, 0.12);
      b.edgeOn = false;
      seg(gap[0], gap[1], 2.92, 3.0, C.teal, 0.14, true);
      b.edgeOn = true;
      // door leaves stand open against the wall (inside), glass-dark with a gold handle
      b.box(gap[0] - 0.12, 0.05, Z0 + D - 1.25, gap[0] - 0.02, 2.85, Z0 + D - 0.05, C.furnDark);
      b.box(gap[1] + 0.02, 0.05, Z0 + D - 1.25, gap[1] + 0.12, 2.85, Z0 + D - 0.05, C.furnDark);
      b.edgeOn = false;
      b.box(gap[0] - 0.02, 1.3, Z0 + D - 1.1, gap[0] + 0.0, 1.5, Z0 + D - 1.0, C.gold, true);
      b.box(gap[1] - 0.0, 1.3, Z0 + D - 1.1, gap[1] + 0.02, 1.5, Z0 + D - 1.0, C.gold, true);
      b.edgeOn = true;
    }
    b.cut = NO_CUT;
  };
  wallSide("z", -1);
  wallSide("z", 1);
  wallSide("x", -1);
  wallSide("x", 1);
  // corner columns
  for (const [cx, cz] of [
    [X0, Z0],
    [X0 + W, Z0],
    [X0, Z0 + D],
    [X0 + W, Z0 + D],
  ]) {
    b.cut = [cx < 0 ? 1 : -1, cz < 0 ? 1 : -1].map((v) => v * 0.7071) as [number, number];
    b.box(cx - 0.45, 0, cz - 0.45, cx + 0.45, WALL_H + 0.05, cz + 0.45, C.trim);
  }
  b.cut = NO_CUT;
  nav.block(X0 - 1, Z0 - 1, X0 + 0.15, Z0 + D + 1, 0.3);
  nav.block(X0 + W - 0.15, Z0 - 1, X0 + W + 1, Z0 + D + 1, 0.3);
  nav.block(X0 - 1, Z0 - 1, X0 + W + 1, Z0 + 0.15, 0.3);
  nav.block(X0 - 1, Z0 + D - 0.15, X0 + W + 1, Z0 + D + 1, 0.3);
  // interior pillars where four zones meet
  for (let c = 1; c < preset.cols; c++)
    for (let r = 1; r < preset.rows; r++) {
      const px = X0 + c * Z;
      const pz = Z0 + r * Z;
      b.slabY(0, WALL_H, px - 0.3, px + 0.3, pz - 0.3, pz + 0.3, 0.12, C.trim);
      b.edgeOn = false;
      b.box(px - 0.31, 0.6, pz + 0.18, px - 0.24, WALL_H - 0.6, pz + 0.24, strip, true);
      b.box(px + 0.18, 0.6, pz + 0.31, px + 0.24, WALL_H - 0.6, pz + 0.24, strip, true);
      b.edgeOn = true;
      nav.block(px - 0.3, pz - 0.3, px + 0.3, pz + 0.3, 0.3);
    }

  /* ---------- furniture */
  const plant = (x: number, z: number, sc = 1) => {
    if (spec.plants === false) return;
    b.cyl(x, 0, z, 0.3 * sc, 0.38 * sc, 0.62 * sc, C.furnLight, 8);
    b.ico(x, 0.62 * sc + 0.5 * sc, z, 0.56 * sc, C.leaf, 1.25);
    b.ico(x + 0.16 * sc, 0.62 * sc + 1.05 * sc, z - 0.1 * sc, 0.34 * sc, C.leaf2, 1.2);
    nav.block(x - 0.4 * sc, z - 0.4 * sc, x + 0.4 * sc, z + 0.4 * sc, 0.2);
  };
  /** a chair in local space facing +z (the sitter looks towards +z) */
  const chairLocal = () => {
    b.cyl(0, 0, 0, 0.26, 0.05, 0.42, C.furnDark, 6);
    b.slabY(0.42, 0.1, -0.3, 0.3, -0.3, 0.3, 0.08, C.cushion);
    b.box(-0.3, 0.52, -0.34, 0.3, 1.15, -0.24, C.furn);
  };
  const chair = (x: number, z: number, heading: number, zone: string, id: string) => {
    b.at(x, z, heading, chairLocal);
    seats.push({ id, zone, x, z, heading, y: 0.5 });
  };
  /** a freestanding wall at the back of a zone with a screen slot (and optional extras) */
  const screenStand = (z: SpaceZone, sw: number, sh: number, y0: number, slotKind: ZoneKind, extra?: (cx: number, zf: number) => void) => {
    const cx = (z.x0 + z.x1) / 2;
    const wz = z.z0 + 0.35;
    const half = Math.min((z.x1 - z.x0) / 2 - 0.8, sw / 2 + 1.6);
    b.slabZ(wz, 0.3, cx - half, cx + half, 0, y0 + sh + 0.75, 0.35, C.wallPanel);
    b.edgeOn = false;
    b.box(cx - half + 0.2, y0 + sh + 0.45, wz + 0.3, cx + half - 0.2, y0 + sh + 0.5, wz + 0.34, strip, true);
    b.edgeOn = true;
    // screen bezel
    b.slabZ(wz + 0.3, 0.06, cx - sw / 2 - 0.12, cx + sw / 2 + 0.12, y0 - 0.12, y0 + sh + 0.12, 0.12, C.furnDark);
    const id = z.id;
    slots.push({ id, zone: z.id, kind: slotKind, label: `${z.label} screen`, w: sw, h: sh, x: cx, y: y0 + sh / 2, z: wz + 0.37, heading: 0 });
    spots.push({ id: `screen:${id}`, kind: "screen", label: "View screen", zone: z.id, at: { x: cx, y: y0 + sh + 0.2, z: wz + 0.4 }, stand: { x: cx, z: Math.min(z.z1 - 0.8, wz + 0.4 + sh * 1.3 + 1) }, slot: id });
    extra?.(cx, wz + 0.36);
    nav.block(cx - half, wz, cx + half, wz + 0.36, 0.3);
  };

  for (const z of zones) {
    const cx = (z.x0 + z.x1) / 2;
    const cz = (z.z0 + z.z1) / 2;
    const zw = z.x1 - z.x0;
    if (z.kind === "lobby") {
      // brand wall: logo left, lobby screen right, gold sign on top
      const wz = z.z0 + 0.35;
      b.slabZ(wz, 0.4, cx - 3.2, cx + 3.2, 0, 3.55, 0.4, brand);
      b.slabZ(wz + 0.4, 0.04, cx - 2.9, cx + 2.9, 2.62, 3.32, 0.12, C.furnDark);
      b.edgeOn = false;
      b.box(cx - 3.0, 0.12, wz + 0.4, cx + 3.0, 0.18, wz + 0.46, strip, true);
      b.edgeOn = true;
      at.quad(cx, 2.97, wz + 0.45, 5.6, 0.62, 0, UV_SIGN);
      at.quad(cx - 1.75, 1.45, wz + 0.42, 1.5, 1.5, 0, UV_LOGO);
      b.slabZ(wz + 0.4, 0.05, cx - 0.65, cx + 2.95, 0.55, 2.4, 0.1, C.furnDark);
      slots.push({ id: z.id, zone: z.id, kind: "lobby", label: "Lobby screen", w: 3.4, h: 1.7, x: cx + 1.15, y: 1.475, z: wz + 0.47, heading: 0 });
      spots.push({ id: `screen:${z.id}`, kind: "screen", label: "View screen", zone: z.id, at: { x: cx + 1.15, y: 2.45, z: wz + 0.5 }, stand: { x: cx + 1.15, z: wz + 3.9 }, slot: z.id });
      nav.block(cx - 3.2, wz, cx + 3.2, wz + 0.45, 0.3);
      // reception desk (chamfered counter, lighter top, brand stripe, teal kick light)
      const dz0 = z.z0 + 2.3;
      b.slabY(0, 1.0, cx - 1.9, cx + 1.9, dz0, dz0 + 0.8, 0.3, C.furn);
      b.slabY(1.0, 0.08, cx - 2.0, cx + 2.0, dz0 - 0.05, dz0 + 0.88, 0.3, C.furnLight);
      b.slabZ(dz0 + 0.8, 0.03, cx - 1.6, cx + 1.6, 0.35, 0.75, 0.1, brand2);
      b.edgeOn = false;
      b.box(cx - 1.8, 0.02, dz0 + 0.8, cx + 1.8, 0.07, dz0 + 0.86, strip, true);
      b.edgeOn = true;
      // a bell on the desk
      b.cyl(cx + 1.2, 1.08, dz0 + 0.45, 0.14, 0.04, 0.14, C.goldToon, 8);
      nav.block(cx - 2.0, dz0, cx + 2.0, dz0 + 0.9, 0.3);
      // doorbell panel next to the entrance (inside, right of the door)
      const px = doorX + 2.3;
      const pz = z.z1 - 0.55;
      b.box(px - 0.32, 0, pz - 0.14, px + 0.32, 1.55, pz + 0.14, C.furnDark);
      b.slabZ(pz - 0.32, 0.18, px - 0.26, px + 0.26, 0.95, 1.45, 0.08, C.furn);
      b.at(px, pz - 0.34, Math.PI, () => {
        b.edgeOn = false;
        b.cyl(0, 1.12, 0, 0.11, 0.11, 0.06, C.gold, 12, true);
        b.edgeOn = true;
      });
      b.edgeOn = false;
      b.box(px - 0.3, 1.5, pz - 0.16, px + 0.3, 1.55, pz + 0.16, strip, true);
      b.edgeOn = true;
      nav.block(px - 0.32, pz - 0.2, px + 0.32, pz + 0.2, 0.25);
      spots.push({ id: "doorbell", kind: "doorbell", label: "Ring the doorbell", zone: z.id, at: { x: px, y: 1.75, z: pz - 0.2 }, stand: { x: px, z: pz - 1.2 } });
      // mainframe console on the left of the lobby (faces +x): the owner's profile
      const mx = z.x0 + 0.9;
      const mz = cz + 0.6;
      b.at(mx, mz, Math.PI / 2, () => {
        b.slabY(0, 0.1, -1.0, 1.0, -0.55, 0.55, 0.12, C.wallDark);
        b.box(-0.85, 0.1, -0.5, 0.85, 1.1, 0.35, C.furn);
        b.box(-0.85, 1.1, -0.5, 0.85, 1.22, 0.55, C.furnLight);
        b.box(-0.72, 1.22, -0.5, 0.72, 2.45, 0.1, C.furnDark);
        b.box(-0.62, 1.32, 0.1, 0.62, 2.35, 0.15, C.furn);
        b.edgeOn = false;
        b.box(-0.52, 1.42, 0.15, 0.52, 2.25, 0.18, C.teal, true);
        b.box(0.45, 0.8, 0.35, 0.56, 0.9, 0.37, C.gold, true);
        b.edgeOn = true;
        for (let k = 0; k < 3; k++) b.box(-0.4, 2.05 - k * 0.2, 0.18, -0.4 + 0.6 - k * 0.12, 2.1 - k * 0.2, 0.19, C.furnDark);
        b.box(-0.6, 2.45, -0.35, -0.52, 2.95, -0.27, C.furnLight);
        b.edgeOn = false;
        b.box(-0.62, 2.95, -0.37, -0.5, 3.05, -0.25, C.teal, true);
        b.edgeOn = true;
      });
      nav.block(mx - 0.6, mz - 1.0, mx + 0.6, mz + 1.0, 0.25);
      spots.push({ id: "mainframe", kind: "mainframe", label: "Meet the owner", zone: z.id, at: { x: mx + 0.2, y: 2.7, z: mz }, stand: { x: mx + 1.6, z: mz } });
      // entrance mat + label, plants either side of the door
      b.slabY(0, 0.02, doorX - 1.2, doorX + 1.2, z.z1 - 1.6, z.z1 - 0.3, 0.2, brand2);
      at.quad(doorX, 0.035, z.z1 - 0.95, 1.9, 0.3, 0, UV_LABEL.entrance, true);
      plant(doorX - 2.0, z.z1 - 0.7, 0.9);
      plant(z.x1 - 0.8, z.z0 + 1.4, 1.1);
      spots.push({ id: "exit", kind: "exit", label: "Back to the room", zone: z.id, at: { x: doorX, y: 3.3, z: z.z1 }, stand: { x: doorX, z: z.z1 - 0.9 } });
    } else if (z.kind === "showcase") {
      // screen + two posters on the back stand
      screenStand(z, Math.min(3.4, zw - 4.2), 1.9, 0.9, "showcase", (scx, zf) => {
        const i0 = zones.indexOf(z) % 2;
        at.quad(scx - Math.min(3.4, zw - 4.2) / 2 - 0.85, 1.85, zf + 0.02, 1.15, 1.15, 0, UV_POSTER[i0 * 2]);
        at.quad(scx + Math.min(3.4, zw - 4.2) / 2 + 0.85, 1.85, zf + 0.02, 1.15, 1.15, 0, UV_POSTER[i0 * 2 + 1]);
      });
      // product plinths in a gentle arc
      const n = Math.min(products.length > 3 ? 4 : 3, Math.max(3, products.length));
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0 : i / (n - 1) - 0.5;
        const px = cx + t * (zw - 2.6);
        const pz = cz + 0.6 - Math.abs(t) * 1.2;
        const ph = 0.95 + (i % 2) * 0.15;
        b.slabY(0, ph, px - 0.45, px + 0.45, pz - 0.45, pz + 0.45, 0.14, C.furnLight);
        b.slabY(ph, 0.06, px - 0.5, px + 0.5, pz - 0.5, pz + 0.5, 0.16, C.furn);
        b.edgeOn = false;
        b.box(px - 0.46, ph + 0.06, pz + 0.46, px + 0.46, ph + 0.09, pz + 0.5, strip, true);
        b.edgeOn = true;
        const pick = (i + Math.floor(rnd() * 3)) % 3;
        if (pick === 0) b.ico(px, ph + 0.42, pz, 0.3, C.goldToon, 1.15);
        else if (pick === 1) b.slabY(ph + 0.06, 0.55, px - 0.22, px + 0.22, pz - 0.22, pz + 0.22, 0.08, brand);
        else b.cyl(px, ph + 0.06, pz, 0.2, 0.14, 0.5, brand2, 10);
        const pr = products[i % products.length];
        at.quad(px, ph * 0.55, pz + 0.47, 0.84, 0.21, 0, UV_PROD[i % products.length]);
        nav.block(px - 0.5, pz - 0.5, px + 0.5, pz + 0.5, 0.25);
        spots.push({ id: `plinth:${z.id}:${i}`, kind: "plinth", label: pr.title.slice(0, 22), zone: z.id, at: { x: px, y: ph + 1.0, z: pz }, stand: { x: px, z: pz + 1.2 }, product: { title: pr.title, price: pr.price, link: pr.link } });
      }
      plant(z.x0 + 0.8, z.z1 - 0.9, 0.8);
    } else if (z.kind === "meeting") {
      screenStand(z, Math.min(4.2, zw - 2.6), 2.3, 0.75, "meeting");
      // table for 8
      const tz = cz + 0.8;
      const hw = Math.min(1.9, zw / 2 - 1.8);
      b.slabY(0.7, 0.08, cx - hw, cx + hw, tz - 0.75, tz + 0.75, 0.4, C.furnLight);
      b.slabY(0.0, 0.7, cx - hw + 0.5, cx + hw - 0.5, tz - 0.25, tz + 0.25, 0.1, C.furnDark);
      b.edgeOn = false;
      b.box(cx - hw + 0.3, 0.66, tz - 0.77, cx + hw - 0.3, 0.7, tz - 0.73, strip, true);
      b.box(cx - hw + 0.3, 0.66, tz + 0.73, cx + hw - 0.3, 0.7, tz + 0.77, strip, true);
      b.edgeOn = true;
      // a conference puck in the middle (gold light = a meeting is possible here)
      b.cyl(cx, 0.78, tz, 0.22, 0.18, 0.05, C.furn, 12);
      b.edgeOn = false;
      b.cyl(cx, 0.83, tz, 0.08, 0.08, 0.02, C.gold, 10, true);
      b.edgeOn = true;
      nav.block(cx - hw, tz - 0.75, cx + hw, tz + 0.75, 0.15);
      const xs = [-1, 0, 1].map((k) => cx + k * (hw - 0.6));
      xs.forEach((x, k) => chair(x, tz - 1.2, 0, z.id, `${z.id}:n${k}`));
      xs.forEach((x, k) => chair(x, tz + 1.2, Math.PI, z.id, `${z.id}:s${k}`));
      chair(cx - hw - 0.55, tz, Math.PI / 2, z.id, `${z.id}:w`);
      chair(cx + hw + 0.55, tz, -Math.PI / 2, z.id, `${z.id}:e`);
      spots.push({ id: `table:${z.id}`, kind: "seat", label: "Join the meeting", zone: z.id, at: { x: cx, y: 1.45, z: tz }, stand: { x: cx, z: tz + 1.9 } });
      plant(z.x1 - 0.7, z.z1 - 0.7, 0.85);
    } else if (z.kind === "lounge") {
      const rx0 = cx - 2.1;
      const rx1 = cx + 2.1;
      b.slabY(0, 0.025, rx0, rx1, cz - 1.7, cz + 1.9, 0.45, brand2);
      // two sofas facing each other + coffee table
      const sofa = (sz: number, face: number, id: string) => {
        b.at(cx, sz, face, () => {
          b.slabY(0, 0.42, -1.5, 1.5, -0.45, 0.45, 0.12, C.cushion);
          b.box(-1.5, 0.42, -0.45, 1.5, 1.05, -0.2, C.furn);
          b.box(-1.65, 0, -0.45, -1.4, 0.72, 0.45, C.furn);
          b.box(1.4, 0, -0.45, 1.65, 0.72, 0.45, C.furn);
        });
        nav.block(cx - 1.65, sz - 0.45, cx + 1.65, sz + 0.45, 0.2);
        for (let k = -1; k <= 1; k += 2) seats.push({ id: `${z.id}:${id}${k > 0 ? "r" : "l"}`, zone: z.id, x: cx + k * 0.75, z: sz + Math.cos(face) * 0.1, heading: face, y: 0.42 });
      };
      sofa(cz - 1.25, 0, "a");
      sofa(cz + 1.45, Math.PI, "b");
      b.slabY(0.36, 0.08, cx - 0.8, cx + 0.8, cz - 0.35, cz + 0.55, 0.18, C.furnLight);
      b.box(cx - 0.7, 0, cz - 0.25, cx - 0.62, 0.36, cz - 0.17, C.furnDark);
      b.box(cx + 0.62, 0, cz + 0.37, cx + 0.7, 0.36, cz + 0.45, C.furnDark);
      b.ico(cx + 0.3, 0.55, cz + 0.1, 0.13, C.goldToon);
      nav.block(cx - 0.8, cz - 0.35, cx + 0.8, cz + 0.55, 0.2);
      // floor lamp (teal shade light)
      b.cyl(z.x0 + 0.9, 0, z.z0 + 0.9, 0.22, 0.22, 0.05, C.furnDark, 8);
      b.cyl(z.x0 + 0.9, 0.05, z.z0 + 0.9, 0.03, 0.03, 1.7, C.furnDark, 6);
      b.edgeOn = false;
      b.cyl(z.x0 + 0.9, 1.75, z.z0 + 0.9, 0.36, 0.22, 0.35, C.tealDim, 10, true);
      b.edgeOn = true;
      nav.block(z.x0 + 0.6, z.z0 + 0.6, z.x0 + 1.2, z.z0 + 1.2, 0.2);
      plant(z.x1 - 0.8, z.z0 + 0.9, 1.2);
      plant(z.x0 + 0.8, z.z1 - 0.9, 1.0);
      spots.push({ id: `sofa:${z.id}`, kind: "seat", label: "Take a seat", zone: z.id, at: { x: cx, y: 1.5, z: cz + 0.1 }, stand: { x: cx + 2.4, z: cz + 0.1 } });
    } else if (z.kind === "stage") {
      // raised stage at the back, screen wall behind it, audience stools
      const sz0 = z.z0 + 0.9;
      const sz1 = z.z0 + 3.4;
      const sw = Math.min(zw - 2.4, 7.4);
      b.slabZ(z.z0 + 0.3, 0.3, cx - sw / 2 - 0.6, cx + sw / 2 + 0.6, 0, 4.0, 0.4, C.wallPanel);
      b.slabZ(z.z0 + 0.6, 0.06, cx - sw / 2 - 0.12, cx + sw / 2 + 0.12, 1.05, 3.65, 0.14, C.furnDark);
      slots.push({ id: z.id, zone: z.id, kind: "stage", label: "Stage screen", w: sw, h: sw * 0.5625 > 2.4 ? 2.4 : sw * 0.5625, x: cx, y: 2.35, z: z.z0 + 0.67, heading: 0 });
      spots.push({ id: `screen:${z.id}`, kind: "screen", label: "View the stage", zone: z.id, at: { x: cx, y: 3.9, z: z.z0 + 0.7 }, stand: { x: cx, z: z.z1 - 1.6 } });
      b.slabY(0, 0.45, cx - sw / 2 - 0.4, cx + sw / 2 + 0.4, sz0 - 0.5, sz1, 0.4, C.furn);
      b.edgeOn = false;
      b.box(cx - sw / 2 - 0.2, 0.36, sz1, cx + sw / 2 + 0.2, 0.42, sz1 + 0.04, strip, true);
      b.edgeOn = true;
      b.slabY(0, 0.22, cx - 0.8, cx + 0.8, sz1, sz1 + 0.45, 0.08, C.furnLight);
      // a lectern
      b.slabY(0.45, 1.05, cx + sw / 2 - 1.4, cx + sw / 2 - 0.8, sz1 - 1.0, sz1 - 0.5, 0.1, C.furnDark);
      b.edgeOn = false;
      b.box(cx + sw / 2 - 1.36, 1.2, sz1 - 0.49, cx + sw / 2 - 0.84, 1.24, sz1 - 0.47, C.gold, true);
      b.edgeOn = true;
      nav.block(cx - sw / 2 - 0.6, z.z0, cx + sw / 2 + 0.6, sz1 + 0.05, 0.25);
      // audience: two rows of stools facing the stage
      const cols = Math.max(3, Math.floor((zw - 2) / 1.3));
      for (let r = 0; r < 2; r++)
        for (let k = 0; k < cols; k++) {
          const x = cx + (k - (cols - 1) / 2) * 1.25;
          const zz = sz1 + 2.0 + r * 1.5;
          b.at(x, zz, Math.PI, () => {
            b.cyl(0, 0, 0, 0.22, 0.05, 0.45, C.furnDark, 6);
            b.slabY(0.45, 0.08, -0.26, 0.26, -0.26, 0.26, 0.08, k % 2 ? C.cushion : brand2);
          });
          seats.push({ id: `${z.id}:${r}${k}`, zone: z.id, x, z: zz, heading: Math.PI, y: 0.5 });
        }
      spots.push({ id: `stage:${z.id}`, kind: "seat", label: "Watch the stage", zone: z.id, at: { x: cx, y: 1.4, z: sz1 + 2.8 }, stand: { x: cx + 0.62, z: sz1 + 2.8 } });
    }
  }

  /* ---------- merge */
  const toonGeo = mergeGeometries(b.toon, false)!;
  const glowGeo = mergeGeometries(b.glow, false)!;
  const edgeGeo = mergeGeometries(b.edges, false)!;
  for (const g of [...b.toon, ...b.glow, ...b.edges]) g.dispose();
  const toon = makeToon(u);
  const glow = makeGlow(u);
  const edges = makeEdges(u);
  const group = new THREE.Group();
  group.name = "holo-space";
  const toonMesh = new THREE.Mesh(toonGeo, toon);
  const glowMesh = new THREE.Mesh(glowGeo, glow);
  const edgeMesh = new THREE.LineSegments(edgeGeo, edges);
  edgeMesh.renderOrder = 3;
  const aGeo = new THREE.BufferGeometry();
  aGeo.setAttribute("position", new THREE.Float32BufferAttribute(at.pos, 3));
  aGeo.setAttribute("uv", new THREE.Float32BufferAttribute(at.uv, 2));
  const atlasMat = makeAtlas(at.tex);
  const atlasMesh = new THREE.Mesh(aGeo, atlasMat);
  atlasMesh.renderOrder = 2;
  group.add(toonMesh, glowMesh, atlasMesh, edgeMesh);
  at.tex.needsUpdate = true;

  // the logo: painted into its atlas cell when it loads (data URI or same-origin)
  let disposed = false;
  if (spec.logo) {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      if (disposed) return;
      try {
        at.ctx.save();
        at.ctx.beginPath();
        at.ctx.rect(30, 190, 196, 196);
        at.ctx.clip();
        at.ctx.drawImage(img, 30, 190, 196, 196);
        at.ctx.restore();
        at.tex.needsUpdate = true;
      } catch {}
    };
    img.src = spec.logo;
  } else {
    // no logo: the brand initials in gold
    const ini = (spec.name ?? "B")
      .split(/\s+/)
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
    at.ctx.fillStyle = "#F2C06B";
    at.ctx.textAlign = "center";
    at.ctx.textBaseline = "middle";
    at.ctx.font = `700 110px ${at.mono}`;
    at.ctx.fillText(ini, 128, 290);
    at.tex.needsUpdate = true;
  }

  /* ---------- screen slots: one plane + one material each */
  type Slot = { def: SpaceSlot; mesh: THREE.Mesh; mat: THREE.ShaderMaterial; tex: THREE.Texture | null; video: HTMLVideoElement | null; own: boolean; cv: HTMLCanvasElement | null };
  const screenSlots = new Map<string, Slot>();
  const paintDefault = (def: SpaceSlot): HTMLCanvasElement => {
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = Math.round((512 * def.h) / def.w);
    const c = cv.getContext("2d")!;
    c.fillStyle = "#0C1017";
    c.fillRect(0, 0, cv.width, cv.height);
    c.strokeStyle = "rgba(114,198,189,0.35)";
    c.lineWidth = 1;
    for (let x = 0; x < cv.width; x += 32) {
      c.beginPath();
      c.moveTo(x + 0.5, 0);
      c.lineTo(x + 0.5, cv.height);
      c.stroke();
    }
    for (let y = 0; y < cv.height; y += 32) {
      c.beginPath();
      c.moveTo(0, y + 0.5);
      c.lineTo(cv.width, y + 0.5);
      c.stroke();
    }
    c.textAlign = "center";
    c.textBaseline = "middle";
    const owner = spec.screens?.find((x) => x.slot === def.kind || x.slot === def.id) ?? (def.kind === "lobby" ? spec.screens?.[0] : undefined);
    const title = (owner?.title ?? (def.kind === "meeting" ? "MEETING ROOM" : def.kind === "stage" ? "ON STAGE" : spec.name ?? "")).toUpperCase().slice(0, 22);
    c.fillStyle = "#F2C06B";
    c.font = `600 ${at.fit(title, 440, 40)}px ${at.mono}`;
    c.fillText(title, 256, cv.height / 2 - 16);
    c.fillStyle = "#72C6BD";
    c.font = `500 18px ${at.mono}`;
    const sub = owner?.body?.slice(0, 40) ?? (def.kind === "meeting" ? "SIT AT THE TABLE TO JOIN · SHARE YOUR SCREEN" : def.kind === "stage" ? "LIVE TALKS · SCREEN WALL" : "SCREEN · " + def.label.toUpperCase());
    c.fillText(sub.toUpperCase(), 256, cv.height / 2 + 26);
    return cv;
  };
  const fitFor = (mat: THREE.ShaderMaterial, def: SpaceSlot, aw: number, ah: number) => {
    const sa = def.w / def.h;
    const ia = aw / Math.max(1, ah);
    const f = mat.uniforms.uFit.value as THREE.Vector4;
    if (!(ia > 0)) f.set(1, 1, 0, 0);
    else if (ia > sa) f.set(1, sa / ia, 0, (1 - sa / ia) / 2);
    else f.set(ia / sa, 1, (1 - ia / sa) / 2, 0);
  };
  for (const def of slots) {
    const mat = makeScreen(u);
    const g = new THREE.PlaneGeometry(def.w, def.h);
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.set(def.x, def.y, def.z);
    mesh.rotation.y = def.heading;
    mesh.renderOrder = 1;
    group.add(mesh);
    const sl: Slot = { def, mesh, mat, tex: null, video: null, own: true, cv: null };
    screenSlots.set(def.id, sl);
  }
  const clearSlot = (sl: Slot) => {
    if (sl.own) sl.tex?.dispose();
    if (sl.video && sl.own) {
      sl.video.pause();
      sl.video.removeAttribute("src");
      sl.video.load();
    }
    sl.tex = null;
    sl.video = null;
    sl.mat.uniforms.uMap.value = null;
    sl.mat.uniforms.uHas.value = 0;
    sl.mat.uniforms.uLive.value = 0;
  };
  const setScreenSource = (slotId: string, src: ScreenSource, opts: { label?: string; mirror?: boolean } = {}) => {
    const sl = screenSlots.get(slotId);
    if (!sl) return;
    clearSlot(sl);
    const m = sl.mat.uniforms;
    m.uMirror.value = opts.mirror ? 1 : 0;
    if (src == null) {
      // back to the owner media / default card
      const cv = (sl.cv ??= paintDefault(sl.def));
      const t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace;
      sl.tex = t;
      sl.own = true;
      m.uMap.value = t;
      m.uHas.value = 1;
      fitFor(sl.mat, sl.def, cv.width, cv.height);
      const owner = spec.screens?.find((x) => x.slot === sl.def.kind || x.slot === sl.def.id) ?? (sl.def.kind === "lobby" ? spec.screens?.[0] : undefined);
      const img = owner?.kind === "image" && owner.src ? (/^(https?:|data:|\/)/.test(owner.src) ? owner.src : `/api/space/media/${owner.src}`) : sl.def.kind === "lobby" ? fallbackArt : undefined;
      if (img) setScreenImage(sl, img);
      return;
    }
    if (typeof src === "string") {
      if (/\.(mp4|webm|m3u8)(\?|$)/i.test(src)) {
        const v = document.createElement("video");
        v.muted = true;
        v.loop = true;
        v.playsInline = true;
        v.crossOrigin = "anonymous";
        v.src = src;
        void v.play().catch(() => {});
        attachVideo(sl, v, true);
      } else setScreenImage(sl, src);
      return;
    }
    if (src instanceof HTMLVideoElement) attachVideo(sl, src, false);
    else if (src instanceof HTMLCanvasElement) {
      const t = new THREE.CanvasTexture(src);
      t.colorSpace = THREE.SRGBColorSpace;
      sl.tex = t;
      sl.own = true;
      m.uMap.value = t;
      m.uHas.value = 1;
      m.uLive.value = 1;
      fitFor(sl.mat, sl.def, src.width, src.height);
    } else if (src instanceof HTMLImageElement) {
      const t = new THREE.Texture(src);
      t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      sl.tex = t;
      sl.own = true;
      m.uMap.value = t;
      m.uHas.value = 1;
      fitFor(sl.mat, sl.def, src.naturalWidth, src.naturalHeight);
    }
  };
  function setScreenImage(sl: Slot, url: string) {
    const img = new Image();
    img.decoding = "async";
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (disposed || !screenSlots.has(sl.def.id)) return;
      if (sl.video) return; // a live feed took the slot meanwhile
      const t = new THREE.Texture(img);
      t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      if (sl.own) sl.tex?.dispose();
      sl.tex = t;
      sl.own = true;
      sl.mat.uniforms.uMap.value = t;
      sl.mat.uniforms.uHas.value = 1;
      fitFor(sl.mat, sl.def, img.naturalWidth || 512, img.naturalHeight || 512);
    };
    img.src = url;
  }
  function attachVideo(sl: Slot, v: HTMLVideoElement, own: boolean) {
    const t = new THREE.VideoTexture(v);
    t.colorSpace = THREE.SRGBColorSpace;
    sl.tex = t;
    sl.video = v;
    sl.own = own;
    sl.mat.uniforms.uMap.value = t;
    sl.mat.uniforms.uHas.value = 1;
    sl.mat.uniforms.uLive.value = 1;
    const fit = () => fitFor(sl.mat, sl.def, v.videoWidth || 16, v.videoHeight || 9);
    fit();
    v.addEventListener("loadedmetadata", fit, { once: true });
    v.addEventListener("resize", fit);
  }
  for (const def of slots) setScreenSource(def.id, null);

  for (const o of group.children) o.frustumCulled = false;
  const setTier = (t: number) => {
    u.uFlat.value = t >= 2 ? 0 : 1;
    // the map's bloom (tier >= 2) lifts bright surfaces: keep toon colours and glow under it (no white blow-out)
    u.uGain.value = t >= 2 ? 0.92 : 1;
    u.uGlowGain.value = t >= 2 ? 0.72 : 0.95;
    edgeMesh.visible = true;
  };
  setTier(tier);

  // keep doorways around spots walkable (stand points)
  for (const sp of spots) if (!nav.ok(sp.stand.x, sp.stand.z)) nav.nearest(sp.stand.x, sp.stand.z, sp.stand);
  const spawn = { x: doorX, z: Z0 + D - 1.4, heading: Math.PI };
  if (!nav.ok(spawn.x, spawn.z)) nav.nearest(spawn.x, spawn.z, spawn);

  return {
    group,
    size,
    width: W,
    depth: D,
    nav,
    zones,
    seats,
    slots,
    spots,
    spawn,
    door: new THREE.Vector3(doorX, 1.5, Z0 + D),
    setScreenSource,
    liveVideo: () => {
      for (const sl of screenSlots.values()) if (sl.video && !sl.video.paused) return true;
      return false;
    },
    setTier,
    dispose: () => {
      disposed = true;
      for (const sl of screenSlots.values()) {
        clearSlot(sl);
        sl.mesh.geometry.dispose();
        sl.mat.dispose();
      }
      toonGeo.dispose();
      glowGeo.dispose();
      edgeGeo.dispose();
      aGeo.dispose();
      at.tex.dispose();
      toon.dispose();
      glow.dispose();
      edges.dispose();
      atlasMat.dispose();
    },
  };
}

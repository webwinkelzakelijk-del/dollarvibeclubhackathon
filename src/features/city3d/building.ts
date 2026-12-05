import * as THREE from "three";
import { KIT } from "@/lib/city3d";
import type { ResolvedBuilding } from "@/features/city/building-svg";
import { emitOf, KIND, mixHex, Parts, T, type PBR } from "./parts";

/**
 * Lane K — procedural 3D buildings (used until / alongside Lane E's kit.glb).
 * Local space: centred on the cell centre, ground at y = 0, footprint KIT.blockSize.
 * The camera looks from +X+Z, so facades facing +X (screen right) and +Z (screen left, the
 * ENTRANCE side) carry windows, the sign and the logo.
 */
const H = KIT.blockSize / 2; // 0.38
const GF = KIT.groundFloorHeight; // 0.22
const FH = KIT.floorHeight; // 0.16

const GLASS: PBR = [0.08, 0.85];
const MATTE: PBR = [0.75, 0.05];
const SATIN: PBR = [0.45, 0.2];
const METAL: PBR = [0.3, 0.9];
const WARM = "#ffb46b";
const COOL = "#9fd0ff";

export type DecalSlot = { sign: [number, number, number, number]; logo: [number, number, number, number] | null }; // uv rects u0,v0,u1,v1

export type BuiltBuilding = {
  body: THREE.BufferGeometry;
  decals: THREE.BufferGeometry | null;
  height: number; // top of the roof (local y)
  topY: number; // top of the main body
};

function rand(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function buildBuilding(b: ResolvedBuilding, seedKey: string, slot: DecalSlot | null): BuiltBuilding {
  const p = new Parts();
  const r = rand(hash(seedKey));
  const led = b.led ?? b.facade;
  const ledE = emitOf(led, KIND.led, 1.6);
  const top = GF + b.floors * FH;
  const style = b.style;

  // ------------------------------------------------------------ ground floor (all styles)
  const podiumR = style === "storefront" ? 0.4 : H;
  if (style === "storefront") {
    // curved glass podium
    const cyl = new THREE.CylinderGeometry(podiumR, podiumR, GF, 40, 1, false);
    p.geo(cyl, T(0, GF / 2, 0), mixHex("#2a3d52", led, 0.12), GLASS);
    const inner = new THREE.CylinderGeometry(podiumR - 0.012, podiumR - 0.012, GF - 0.05, 40, 1, true);
    p.geo(inner, T(0, GF / 2, 0), "#1b2430", MATTE, emitOf(WARM, KIND.window, 1));
    p.geo(new THREE.CylinderGeometry(podiumR + 0.015, podiumR + 0.015, 0.025, 40), T(0, GF, 0), b.accent === "#F4F1E9" ? led : b.accent, SATIN);
  } else {
    const base = style === "studio" ? "#20262f" : style === "brick-loft" ? "#3a2f2a" : "#2b3440";
    p.box(-H, 0, -H, H, GF, H, base, SATIN);
    // shop glazing on the two visible faces + warm interior light at night
    p.quad("+z", H + 0.002, -H + 0.04, H - 0.04, 0.03, GF - 0.05, "#22344a", GLASS, emitOf(WARM, KIND.window, 0.6));
    p.quad("+x", H + 0.002, -H + 0.04, H - 0.04, 0.03, GF - 0.05, "#22344a", GLASS, emitOf(WARM, KIND.window, 0.45));
    // entrance door
    p.quad("+z", H + 0.004, -0.06, 0.06, 0.0, 0.14, "#0e141b", METAL);
  }
  if (style === "landmark") {
    for (let i = 0; i < 5; i++) {
      const x = -H + 0.07 + (i * (2 * H - 0.14)) / 4;
      p.geo(new THREE.CylinderGeometry(0.022, 0.025, GF, 10), T(x, GF / 2, H + 0.03), "#f4f1ea", MATTE);
    }
    p.box(-H - 0.02, GF - 0.02, -H - 0.02, H + 0.02, GF + 0.02, H + 0.05, "#f7f4ee", MATTE);
  }
  // LED band at the top of the ground floor (brand)
  p.box(-H - 0.006, GF - 0.006, -H - 0.006, H + 0.006, GF + 0.006, H + 0.006, led, SATIN, ledE);

  // ------------------------------------------------------------ upper floors
  for (let f = 0; f < b.floors; f++) {
    const y0 = GF + f * FH;
    const y1 = y0 + FH;
    let h = H - 0.02;
    if (style === "glass-tower") h = H - 0.02 - (f / Math.max(1, b.floors)) * 0.07; // taper
    if (style === "brick-loft" && f % 2 === 1) h = H - 0.05; // stepped terraces
    const body =
      style === "glass-tower"
        ? mixHex("#9fbbd3", led, 0.14)
        : style === "office"
          ? mixHex("#eef1f4", led, 0.05)
          : style === "brick-loft"
            ? mixHex("#c88a68", led, 0.18)
            : style === "storefront"
              ? mixHex("#f3f0ea", led, 0.1)
              : style === "studio"
                ? mixHex("#1d2430", led, 0.12)
                : "#f6f4ef";
    const bodyPBR: PBR = style === "glass-tower" ? GLASS : style === "studio" ? SATIN : MATTE;
    p.box(-h, y0, -h, h, y1, h, body, bodyPBR);
    windows(p, style, h, y0, y1, r, led);
    // floor slab line
    if (style === "office" || style === "storefront" || style === "landmark") p.box(-h - 0.004, y1 - 0.012, -h - 0.004, h + 0.004, y1, h + 0.004, "#fbfbfa", MATTE);
    if (style === "glass-tower" && f % 2 === 1) p.box(-h - 0.004, y1 - 0.006, -h - 0.004, h + 0.004, y1, h + 0.004, led, SATIN, ledE);
    if (style === "brick-loft" && f % 2 === 1) {
      // terrace railing on the setback
      p.box(-H + 0.02, y0, H - 0.05, H - 0.02, y0 + 0.03, H - 0.02, "#e9e2d6", MATTE);
    }
  }
  const topH = style === "glass-tower" ? H - 0.02 - 0.07 * ((b.floors - 1) / Math.max(1, b.floors)) : H - 0.02;

  // vertical LED corner strips (brand) on the visible corners
  if (b.floors > 0) {
    const cs = 0.008;
    for (const [x, z] of [
      [topH, topH],
      [topH, -topH],
      [-topH, topH],
    ])
      p.box(x - cs, GF, z - cs, x + cs, top, z + cs, led, SATIN, ledE);
    p.box(-topH - cs, top - cs, -topH - cs, topH + cs, top + cs, topH + cs, led, SATIN, ledE);
  }

  // studio: giant LED screen on the +X face
  if (style === "studio" && b.floors > 0) {
    const sh = Math.min(top - GF - 0.04, FH * 2.2);
    p.quad("+x", topH + 0.004, -topH + 0.05, topH - 0.05, top - 0.03 - sh, top - 0.03, "#0b0f15", SATIN, emitOf(led, KIND.led, 1.25));
  }

  // ------------------------------------------------------------ roof
  const roofTop = roof(p, b, top, topH, led);

  return { body: p.build(), decals: slot ? buildDecals(b, slot) : null, height: roofTop, topY: top };
}

function windows(p: Parts, style: ResolvedBuilding["style"], h: number, y0: number, y1: number, r: () => number, led: string) {
  const fh = y1 - y0;
  const faces: ("+x" | "+z")[] = ["+x", "+z"];
  for (const face of faces) {
    const plane = h + 0.002;
    if (style === "office" || style === "storefront") {
      // ribbon window
      const lit = r() < 0.7;
      p.quad(face, plane, -h + 0.03, h - 0.03, y0 + fh * 0.28, y0 + fh * 0.78, "#2c3e52", GLASS, lit ? emitOf(WARM, 1, 0.6) : undefined);
      continue;
    }
    const n = style === "glass-tower" ? 6 : style === "landmark" ? 4 : 5;
    const span = 2 * h - 0.06;
    const ww = span / n;
    for (let i = 0; i < n; i++) {
      const u0 = -h + 0.03 + i * ww;
      const lit = r() < (style === "studio" ? 0.45 : 0.62);
      const col = style === "glass-tower" ? mixHex("#4d6e8c", led, 0.1) : style === "studio" ? "#0d1218" : "#2a3644";
      const [a, bb, c0, c1] =
        style === "glass-tower" ? [u0 + 0.004, u0 + ww - 0.004, y0 + 0.012, y1 - 0.012] : style === "brick-loft" || style === "landmark" ? [u0 + ww * 0.24, u0 + ww * 0.76, y0 + fh * 0.18, y0 + fh * 0.82] : [u0 + ww * 0.1, u0 + ww * 0.9, y0 + fh * 0.3, y0 + fh * 0.7];
      p.quad(face, plane, a, bb, c0, c1, col, GLASS, lit ? emitOf(style === "glass-tower" ? COOL : WARM, 1, style === "glass-tower" ? 0.5 : 0.65) : undefined);
    }
  }
}

function roof(p: Parts, b: ResolvedBuilding, top: number, h: number, led: string): number {
  const ledE = emitOf(led, KIND.led, 1.7);
  p.box(-h, top, -h, h, top + 0.025, h, "#d9dde2", MATTE);
  switch (b.rooftop) {
    case "garden": {
      p.box(-h + 0.03, top + 0.025, -h + 0.03, h - 0.03, top + 0.045, h - 0.03, "#5d9a5a", MATTE);
      for (const [x, z, s] of [
        [-0.15, -0.12, 0.07],
        [0.13, -0.1, 0.06],
        [0.1, 0.14, 0.08],
        [-0.12, 0.12, 0.055],
      ])
        p.geo(new THREE.SphereGeometry(s, 10, 8), T(x, top + 0.045 + s * 0.8, z), "#4f8f55", MATTE);
      return top + 0.2;
    }
    case "terrace": {
      p.box(-h + 0.03, top + 0.025, -h + 0.03, h - 0.03, top + 0.04, h - 0.03, "#b48a63", MATTE);
      p.box(-h, top + 0.025, h - 0.01, h, top + 0.085, h, "#eef0f2", GLASS);
      p.box(h - 0.01, top + 0.025, -h, h, top + 0.085, h, "#eef0f2", GLASS);
      for (const [x, z] of [
        [-0.12, 0.05],
        [0.12, -0.08],
      ]) {
        p.geo(new THREE.CylinderGeometry(0.006, 0.006, 0.1, 6), T(x, top + 0.09, z), "#d9d2c4", METAL);
        p.geo(new THREE.ConeGeometry(0.09, 0.04, 16), T(x, top + 0.15, z), b.accent === "#F4F1E9" ? led : b.accent, MATTE);
      }
      // string lights
      p.box(-h, top + 0.11, h - 0.006, h, top + 0.116, h, WARM, MATTE, emitOf(WARM, KIND.led, 1));
      return top + 0.2;
    }
    case "antenna": {
      p.box(-h * 0.5, top + 0.025, -h * 0.5, h * 0.5, top + 0.08, h * 0.5, "#c7ccd3", SATIN);
      p.geo(new THREE.ConeGeometry(0.035, 0.55, 12), T(0, top + 0.08 + 0.275, 0), "#e3e7ec", METAL);
      p.geo(new THREE.SphereGeometry(0.025, 10, 8), T(0, top + 0.65, 0), "#ffffff", SATIN, emitOf(led, KIND.led, 3));
      return top + 0.68;
    }
    case "billboard": {
      p.box(-0.32, top + 0.07, 0.02, 0.32, top + 0.25, 0.045, "#10151d", SATIN);
      p.box(-0.33, top + 0.065, 0.045, 0.33, top + 0.255, 0.05, led, SATIN, ledE);
      p.box(-0.25, top + 0.025, 0.02, -0.23, top + 0.07, 0.04, "#9aa3ad", METAL);
      p.box(0.23, top + 0.025, 0.02, 0.25, top + 0.07, 0.04, "#9aa3ad", METAL);
      return top + 0.27;
    }
    case "dome": {
      p.geo(new THREE.CylinderGeometry(0.27, 0.29, 0.06, 40), T(0, top + 0.055, 0), "#eceae4", MATTE);
      const dome = new THREE.SphereGeometry(0.26, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2);
      p.geo(dome, T(0, top + 0.085, 0), mixHex("#cfe7ee", led, 0.12), GLASS, emitOf(led, KIND.edge, 0.35));
      for (let i = 0; i < 6; i++) {
        const rib = new THREE.TorusGeometry(0.262, 0.005, 6, 24, Math.PI);
        rib.rotateY((i * Math.PI) / 6);
        p.geo(rib, T(0, top + 0.085, 0), led, SATIN, ledE);
      }
      p.geo(new THREE.SphereGeometry(0.018, 8, 6), T(0, top + 0.36, 0), "#f2c06b", METAL, emitOf("#f2c06b", KIND.led, 1.2));
      return top + 0.38;
    }
    default: {
      // flat roof = landing pad
      p.geo(new THREE.CylinderGeometry(0.24, 0.24, 0.02, 40), T(0, top + 0.035, 0), "#3a424d", SATIN);
      const ring = new THREE.TorusGeometry(0.22, 0.008, 6, 48);
      ring.rotateX(Math.PI / 2);
      p.geo(ring, T(0, top + 0.047, 0), led, SATIN, ledE);
      p.box(-0.06, top + 0.046, -0.012, 0.06, top + 0.05, 0.012, "#ffffff", MATTE, emitOf("#ffffff", KIND.edge, 0.6));
      p.box(-0.06, top + 0.046, -0.07, -0.04, top + 0.05, 0.07, "#ffffff", MATTE, emitOf("#ffffff", KIND.edge, 0.6));
      p.box(0.04, top + 0.046, -0.07, 0.06, top + 0.05, 0.07, "#ffffff", MATTE, emitOf("#ffffff", KIND.edge, 0.6));
      return top + 0.06;
    }
  }
}

/* ---------------------------------- atlas quads ---------------------------------- */
/** Sign (+ billboard) and logo quads with atlas UVs, in the local space of the building (+ offset). */
export function buildDecals(b: ResolvedBuilding, slot: DecalSlot, offset?: THREE.Vector3): THREE.BufferGeometry {
  const style = b.style;
  const top = GF + b.floors * FH;
  const topH = style === "glass-tower" ? H - 0.02 - 0.07 * ((b.floors - 1) / Math.max(1, b.floors)) : H - 0.02;
  const front = (style === "storefront" ? 0.4 : H) + 0.02;
  const quads: THREE.BufferGeometry[] = [];
  const sw = style === "storefront" ? 0.62 : 2 * H - 0.1;
  quads.push(uvQuad("+z", front, -sw / 2, sw / 2, GF + 0.012, GF + 0.012 + sw / 8, slot.sign));
  if (b.rooftop === "billboard") quads.push(uvQuad("+z", 0.05, -0.3, 0.3, top + 0.08, top + 0.08 + 0.15, slot.sign));
  if (slot.logo && b.floors > 0) {
    const s = Math.min(0.2, FH * 1.15);
    quads.push(uvQuad("+x", topH + 0.006, topH - 0.05 - s, topH - 0.05, top - 0.04 - s, top - 0.04, slot.logo));
  }
  const g = mergeQuads(quads);
  if (offset) g.translate(offset.x, offset.y, offset.z);
  return g;
}

function uvQuad(face: "+x" | "+z", plane: number, u0: number, u1: number, y0: number, y1: number, rect: [number, number, number, number]): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(u1 - u0, y1 - y0);
  const uv = g.getAttribute("uv") as THREE.BufferAttribute;
  const [a, b, c, d] = rect;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? c : a, uv.getY(i) ? d : b);
  const uc = (u0 + u1) / 2;
  const yc = (y0 + y1) / 2;
  if (face === "+z") g.translate(uc, yc, plane);
  else {
    g.rotateY(Math.PI / 2);
    g.translate(plane, yc, -uc);
  }
  return g;
}
function mergeQuads(qs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (const q of qs) {
    const base = pos.length / 3;
    const P = q.getAttribute("position");
    const U = q.getAttribute("uv");
    for (let i = 0; i < P.count; i++) {
      pos.push(P.getX(i), P.getY(i), P.getZ(i));
      uv.push(U.getX(i), U.getY(i));
    }
    const I = q.index!;
    for (let i = 0; i < I.count; i++) idx.push(base + I.getX(i));
    q.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

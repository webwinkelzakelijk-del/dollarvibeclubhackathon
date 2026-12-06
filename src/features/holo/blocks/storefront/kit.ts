/**
 * STOREFRONT KIT — assembles one brand building out of parts (boxes + tapered cylinders) for its archetype spec.
 *
 * Building-local frame: origin = ground centre, x across the front, y up, z towards the FRONT (+z = south = the home
 * camera), so every shopfront and fascia sign faces the default view. Metres at the map's 40 m cell (k = cell / 40).
 * Pure + allocation free: it only calls the sink (the instanced layer writes straight into its typed arrays).
 *
 * Parts carry a material id (shader) + 3 params + a colour + an LOD detail level (0 massing, 1 medium, 2 fine):
 * far zoom keeps only level 0 (the massing, shopfront, fascia sign, roof landmarks).
 */
import { ARCH, EXTRA, ROOF, WIN, type StoreSpec } from "./archetypes";

/** material ids (shader `mat`) */
export const MAT = {
  WALL: 0,
  SHOP: 1,
  DOOR: 2,
  TRIM: 3,
  FASCIA: 4,
  AWNING: 5,
  NEON: 6,
  METAL: 7,
  GREEN: 8,
  WOOD: 9,
  EXTRA: 10,
  BILLBOARD: 11,
  GLASS: 12,
  SOLAR: 13,
} as const;

export type RGB = { r: number; g: number; b: number };
/** per-building colours (linear) */
export type Pal = { wall: RGB; trim: RGB; brand: RGB; accent: RGB };
/** shared colours (linear), set once by the layer */
export type Common = { dark: RGB; metal: RGB; green: RGB; wood: RGB; glass: RGB; gold: RGB; cream: RGB; red: RGB; solar: RGB };

export interface PartSink {
  /** box centred at (cx, cy, cz) (building-local), size sx, sy, sz, rotated rx about X (front edge down for rx > 0) */
  box(mat: number, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, rx: number, p1: number, p2: number, p3: number, c: RGB, detail: number): void;
  /** vertical cylinder (diameter dm, height sy), top radius scaled by taper (0 = cone), tilted rx about X */
  cyl(mat: number, cx: number, cy: number, cz: number, dm: number, sy: number, rx: number, p1: number, p2: number, taper: number, c: RGB, detail: number): void;
}

/** the shopfront band of a building of width W: ground floor height, fascia height / width, first upper-floor y */
export function shopBand(W: number, k: number): { G: number; F: number; FW: number; U: number } {
  const G = 9 * k;
  const FW = W * 0.9;
  const F = FW / 4.87; // the sign plate's aspect (crisp text, never stretched)
  return { G, F, FW, U: G + F + 0.7 * k };
}

/** storey height of the upper floors (window rows), metres at k = 1 */
export const STOREY = 3.7;

/**
 * Write every part of one storefront. W, D, H = body footprint + height (vote floors included), crownH = the roof
 * feature band. Returns nothing; parts go to the sink in a fixed order (so a vote-growth rewrite keeps slots).
 */
/** the fascia sign leans back by this much (rad) so its face looks up toward the home camera */
export const FASCIA_TILT = 0.26;

export function writeStore(o: PartSink, s: StoreSpec, p: Pal, C: Common, W: number, D: number, H: number, crownH: number, k: number) {
  const { G, F, FW, U } = shopBand(W, k);
  const zf = D / 2;
  const wallP1 = s.wall;
  const winP2 = s.win;
  /* ---------------- massing: one to three tiers ---------------- */
  // tiers: [y0, y1, w, d, zc]
  let topW = W;
  let topD = D;
  let topZ = 0;
  let lowerTop = H;
  const up = Math.max(0, H - U);
  if (s.setback === 0 || up < 10 * k) {
    o.box(MAT.WALL, 0, H / 2, 0, W, H, D, 0, wallP1, winP2, U, p.wall, 0);
    o.box(MAT.TRIM, 0, H + 0.3 * k, 0, W + 0.9 * k, 0.6 * k, D + 0.9 * k, 0, 0, 0, 0, p.trim, 1);
  } else if (s.setback === 1 || up < 20 * k) {
    const h1 = U + up * 0.58;
    lowerTop = h1;
    o.box(MAT.WALL, 0, h1 / 2, 0, W, h1, D, 0, wallP1, winP2, U, p.wall, 0);
    o.box(MAT.TRIM, 0, h1 + 0.3 * k, 0, W + 0.9 * k, 0.6 * k, D + 0.9 * k, 0, 0, 0, 0, p.trim, 1);
    topW = W * 0.76;
    topD = D * 0.7;
    topZ = -D * 0.15;
    o.box(MAT.WALL, 0, h1 + (H - h1) / 2, topZ, topW, H - h1, topD, 0, wallP1, winP2, U, p.wall, 0);
    o.box(MAT.TRIM, 0, H + 0.3 * k, topZ, topW + 0.8 * k, 0.6 * k, topD + 0.8 * k, 0, 0, 0, 0, p.trim, 1);
    // terrace on the setback: glass railing along the front ledge + planters
    o.box(MAT.GLASS, 0, h1 + 0.6 * k + 0.6 * k, zf - 0.5 * k, W * 0.94, 1.2 * k, 0.15 * k, 0, 0, 0, 0, C.glass, 2);
    o.box(MAT.GREEN, -W * 0.3, h1 + 0.6 * k + 0.5 * k, zf - 1.6 * k, W * 0.22, 1.0 * k, 1.4 * k, 0, 0, 0, 0, C.green, 2);
    o.box(MAT.GREEN, W * 0.3, h1 + 0.6 * k + 0.5 * k, zf - 1.6 * k, W * 0.22, 1.0 * k, 1.4 * k, 0, 0, 0, 0, C.green, 2);
  } else {
    const h1 = U + up * 0.42;
    const h2 = U + up * 0.74;
    lowerTop = h1;
    o.box(MAT.WALL, 0, h1 / 2, 0, W, h1, D, 0, wallP1, winP2, U, p.wall, 0);
    o.box(MAT.TRIM, 0, h1 + 0.3 * k, 0, W + 0.9 * k, 0.6 * k, D + 0.9 * k, 0, 0, 0, 0, p.trim, 1);
    const w2 = W * 0.8, d2 = D * 0.8, z2 = -D * 0.08;
    o.box(MAT.WALL, 0, h1 + (h2 - h1) / 2, z2, w2, h2 - h1, d2, 0, wallP1, winP2, U, p.wall, 0);
    o.box(MAT.TRIM, 0, h2 + 0.3 * k, z2, w2 + 0.8 * k, 0.6 * k, d2 + 0.8 * k, 0, 0, 0, 0, p.trim, 1);
    topW = W * 0.6;
    topD = D * 0.6;
    topZ = -D * 0.16;
    o.box(MAT.WALL, 0, h2 + (H - h2) / 2, topZ, topW, H - h2, topD, 0, wallP1, winP2, U, p.wall, 0);
    o.box(MAT.TRIM, 0, H + 0.3 * k, topZ, topW + 0.7 * k, 0.6 * k, topD + 0.7 * k, 0, 0, 0, 0, p.trim, 1);
    o.box(MAT.GLASS, 0, h1 + 1.2 * k, zf - 0.5 * k, W * 0.94, 1.2 * k, 0.15 * k, 0, 0, 0, 0, C.glass, 2);
  }
  const zTopFront = topZ + topD / 2;

  /* ---------------- shopfront ---------------- */
  const pw = 1.25 * k;
  const pilCol = s.door === 3 ? C.wood : p.trim;
  const pilH = G + F + 0.7 * k;
  if (s.pilasters >= 2) {
    o.box(MAT.TRIM, -W / 2 + pw / 2 + 0.2 * k, pilH / 2, zf + 0.35 * k, pw, pilH, 0.7 * k, 0, 0, 0, 0, pilCol, 1);
    o.box(MAT.TRIM, W / 2 - pw / 2 - 0.2 * k, pilH / 2, zf + 0.35 * k, pw, pilH, 0.7 * k, 0, 0, 0, 0, pilCol, 1);
  }
  const shutter = s.door === 2;
  const dw = shutter ? W * 0.36 : s.door === 1 ? 4.4 * k : 2.8 * k;
  const dh = shutter ? G * 0.86 : G * 0.8;
  if (s.pilasters >= 3) {
    o.box(MAT.TRIM, -dw / 2 - pw / 2 - 0.3 * k, G / 2, zf + 0.3 * k, pw * 0.8, G, 0.6 * k, 0, 0, 0, 0, pilCol, 1);
    o.box(MAT.TRIM, dw / 2 + pw / 2 + 0.3 * k, G / 2, zf + 0.3 * k, pw * 0.8, G, 0.6 * k, 0, 0, 0, 0, pilCol, 1);
  }
  o.box(MAT.DOOR, 0, dh / 2, zf + 0.12 * k, dw, dh, 0.3 * k, 0, s.door, 0, 0, s.door === 3 ? C.wood : p.trim, 0);
  // display windows either side of the door (they show the brand's room art: left / right half)
  const inner = W - 2 * (s.pilasters >= 2 ? pw + 0.5 * k : 0.6 * k);
  const gap = (s.pilasters >= 3 ? pw + 0.9 * k : 0.6 * k);
  const ww = Math.max(2 * k, (inner - dw) / 2 - gap);
  const sill = shutter ? 2.4 * k : 0.9 * k;
  const wh = (shutter ? G * 0.6 : G * 0.74) - (shutter ? 0.6 * k : 0);
  for (let side = -1; side <= 1; side += 2) {
    const x = side * (dw / 2 + gap + ww / 2);
    o.box(MAT.SHOP, x, sill + wh / 2, zf + 0.15 * k, ww, wh, 0.3 * k, 0, s.mullions, s.arched ? 1 : 0, side < 0 ? 0 : 1, p.trim, 0);
    o.box(MAT.TRIM, x, sill / 2, zf + 0.2 * k, ww + 0.4 * k, sill, 0.4 * k, 0, 0, 0, 0, s.door === 3 ? C.wood : p.trim, 2);
  }
  // FASCIA: the brand's sign band above the shopfront (sign atlas plate: logo + name in Signs gold)
  // leans back a little (a lectern sign): readable from the raised home camera, never a sliver
  o.box(MAT.FASCIA, 0, G + F / 2, zf + 0.55 * k + F * 0.12, FW, F, 1.1 * k, -FASCIA_TILT, 0, 0, 0, C.dark, 0);
  o.box(MAT.TRIM, 0, G + F + 0.3 * k, zf + 0.6 * k, FW + 1.2 * k, 0.6 * k, 1.5 * k, 0, 0, 0, 0, s.gold ? C.gold : p.trim, 1);

  /* ---------------- portico (gallery / civic): columns + entablature in front of the shopfront ---------------- */
  if (s.columns) {
    const ch = G - 0.7 * k;
    for (let i = 0; i < 4; i++) {
      const x = (i < 2 ? -1 : 1) * (i % 2 ? W * 0.44 - 1 * k : dw / 2 + 1.4 * k);
      o.cyl(MAT.TRIM, x, ch / 2, zf + 3.4 * k, 1.3 * k, ch, 0, 0, 0, 0.88, p.trim, 1);
    }
    o.box(MAT.TRIM, 0, G - 0.35 * k, zf + 2.0 * k, W * 0.94, 0.7 * k, 4.0 * k, 0, 0, 0, 0, p.trim, 1);
  }

  /* ---------------- awning / canopy ---------------- */
  if (s.awning === 1 || s.awning === 2) {
    const ad = 3.4 * k;
    o.box(MAT.AWNING, 0, G - 0.9 * k, zf + ad / 2 + 0.1 * k, W * 0.84, 0.35 * k, ad, 0.32, s.awning === 2 ? 7 : 9, s.awning === 2 ? 1 : 0, 0, p.brand, 1);
  } else if (s.awning === 3) {
    o.box(MAT.METAL, 0, G - 0.25 * k, zf + 1.9 * k, W * 0.88, 0.5 * k, 3.8 * k, 0, 0, 0, 0, C.metal, 1);
  } else if (s.awning === 4) {
    o.box(MAT.GLASS, 0, G - 0.2 * k, zf + 2.1 * k, W * 0.8, 0.25 * k, 4.2 * k, 0, 0, 0, 0, C.glass, 1);
  } else if (s.awning === 5) {
    // arcade marquee: a deep lit canopy, neon along its front edge
    o.box(MAT.METAL, 0, G - 0.6 * k, zf + 2.3 * k, W * 0.66, 1.2 * k, 4.6 * k, 0, 0, 0, 0, C.dark, 1);
    o.box(MAT.NEON, 0, G - 1.15 * k, zf + 4.65 * k, W * 0.66, 0.35 * k, 0.3 * k, 0, 1, 0, 0, p.accent, 1);
    o.box(MAT.NEON, 0, G - 0.05 * k, zf + 4.65 * k, W * 0.66, 0.35 * k, 0.3 * k, 0, 1, 0, 0, p.brand, 1);
  }

  /* ---------------- neon ---------------- */
  if (s.neon === 1) o.box(MAT.NEON, 0, G + 0.15 * k, zf + 1.2 * k, FW * 0.96, 0.3 * k, 0.3 * k, 0, 0, 0, 0, p.brand, 1);
  else if (s.neon === 2 && lowerTop - U > 2 * k) {
    for (let side = -1; side <= 1; side += 2) o.box(MAT.NEON, side * (W / 2 + 0.05 * k), (U + lowerTop) / 2, zf + 0.05 * k, 0.4 * k, lowerTop - U - 1 * k, 0.4 * k, 0, 0, 0, 0, p.brand, 1);
  } else if (s.neon === 3) {
    const S = STOREY * k;
    for (let j = 0, y = U + 2 * S; j < 4 && y < lowerTop - 1 * k; j++, y += 2 * S) o.box(MAT.NEON, 0, y, zf + 0.12 * k, W * 0.98, 0.28 * k, 0.28 * k, 0, 0, 0, 0, j % 2 ? p.accent : p.brand, 1);
  } else if (s.neon === 4) {
    o.box(MAT.NEON, -W / 2 + 0.6 * k, G / 2, zf + 0.5 * k, 0.4 * k, G, 0.4 * k, 0, 1, 0, 0, p.brand, 1);
    o.box(MAT.NEON, W / 2 - 0.6 * k, G / 2, zf + 0.5 * k, 0.4 * k, G, 0.4 * k, 0, 1, 0, 0, p.brand, 1);
    o.box(MAT.NEON, 0, G + F + 0.8 * k, zf + 0.7 * k, W - 0.8 * k, 0.35 * k, 0.4 * k, 0, 1, 0, 0, p.accent, 1);
  }
  if (s.neon === 5 || s.gold) {
    const nc = s.gold ? C.gold : p.brand;
    o.box(MAT.NEON, 0, H - 0.45 * k, zTopFront + 0.08 * k, topW, 0.35 * k, 0.3 * k, 0, 0, 0, 0, nc, 1);
    o.box(MAT.NEON, -topW / 2 - 0.08 * k, H - 0.45 * k, topZ, 0.3 * k, 0.35 * k, topD, 0, 0, 0, 0, nc, 1);
    o.box(MAT.NEON, topW / 2 + 0.08 * k, H - 0.45 * k, topZ, 0.3 * k, 0.35 * k, topD, 0, 0, 0, 0, nc, 1);
  }

  /* ---------------- upper front: balconies, fins, extra sign ---------------- */
  const S = STOREY * k;
  if (s.balconies > 0 && !s.screen) {
    const nc = s.balconies === 1 ? 1 : 2;
    const bw = W * (nc === 1 ? 0.34 : 0.26);
    let rows = 0;
    for (let y = U + S * 1.0; rows < 3 && y < lowerTop - S * 0.9; y += S * 2, rows++)
      for (let c = 0; c < nc; c++) {
        const x = nc === 1 ? 0 : (c ? 1 : -1) * W * 0.27;
        const iron = s.arch === ARCH.LOFT; // fire-escape steel on lofts, slab + flower box elsewhere
        o.box(iron ? MAT.METAL : MAT.TRIM, x, y, zf + 0.85 * k, bw, 0.28 * k, 1.7 * k, 0, 0, 0, 0, iron ? C.dark : p.trim, 2);
        o.box(iron ? MAT.METAL : MAT.GLASS, x, y + 0.6 * k, zf + 1.65 * k, bw, 1.0 * k, 0.12 * k, 0, 0, 0, 0, iron ? C.dark : C.glass, 2);
        if (s.arch === ARCH.BOUTIQUE || s.arch === ARCH.CAFE) o.box(MAT.GREEN, x, y + 0.45 * k, zf + 1.45 * k, bw * 0.8, 0.5 * k, 0.5 * k, 0, 0, 0, 0, C.green, 2);
      }
  }
  if (s.fins && lowerTop - U > 3 * k) {
    for (let i = 0; i < 6; i++) {
      const x = -W / 2 + W * ((i + 0.5) / 6);
      o.box(MAT.TRIM, x, (U + lowerTop) / 2, zf + 0.4 * k, 0.35 * k, lowerTop - U - 0.4 * k, 0.8 * k, 0, 0, 0, 0, s.gold ? C.gold : p.trim, 1);
    }
  }
  if (s.extra !== EXTRA.NONE) {
    // a small lit sign (ON AIR, OPEN, CAFE, 5G...) on the upper front, left of centre, just above the fascia
    const ew = Math.min(8 * k, W * 0.36);
    o.box(MAT.EXTRA, -W / 2 + ew / 2 + 1.6 * k, U + ew / 8 + 0.9 * k, zf + 0.35 * k, ew, ew / 4, 0.4 * k, -0.2, s.extra, 0, 0, s.arch === ARCH.CREATOR ? C.red : p.brand, 1);
  }

  /* ---------------- street furniture ---------------- */
  const zs = zf + 5.2 * k;
  if (s.sidewalk === 1) {
    for (let side = -1; side <= 1; side += 2) {
      const x = side * (W / 2 - 2.0 * k);
      o.cyl(MAT.WOOD, x, 0.45 * k, zs, 1.5 * k, 0.9 * k, 0, 0, 0, 1, C.wood, 2);
      o.cyl(MAT.METAL, x, 1.5 * k, zs, 0.18 * k, 3.0 * k, 0, 0, 0, 1, C.metal, 2);
      o.cyl(MAT.AWNING, x, 3.3 * k, zs, 3.6 * k, 0.9 * k, 0, 0, 0, 0.05, p.accent, 2);
    }
  } else if (s.sidewalk === 2) {
    for (let side = -1; side <= 1; side += 2) {
      const x = side * (dw / 2 + 1.4 * k);
      o.cyl(MAT.TRIM, x, 0.5 * k, zf + 1.8 * k, 1.4 * k, 1.0 * k, 0, 0, 0, 0.85, p.trim, 2);
      o.cyl(MAT.GREEN, x, 1.6 * k, zf + 1.8 * k, 1.5 * k, 1.6 * k, 0, 0, 0, 0.3, C.green, 2);
    }
  } else if (s.sidewalk === 3) {
    o.box(MAT.WOOD, -W * 0.3, 0.45 * k, zs, 3.6 * k, 0.4 * k, 1.0 * k, 0, 0, 0, 0, C.wood, 2);
    o.box(MAT.METAL, W * 0.3, 0.6 * k, zs, 3.2 * k, 1.2 * k, 0.15 * k, 0, 0, 0, 0, C.metal, 2);
  }

  /* ---------------- roof ---------------- */
  writeRoof(o, s.roof, 0, H, topZ, topW, topD, crownH, s, p, C, k, true);
  if (s.sig !== ROOF.FLAT) writeRoof(o, s.sig, topW * 0.28, H, topZ + topD * 0.18, topW * 0.4, topD * 0.5, crownH, s, p, C, k, false);
  else {
    // quiet roofs still get rooftop plant: an HVAC box + a stair hut
    o.box(MAT.METAL, topW * 0.26, H + 1.2 * k, topZ + topD * 0.2, Math.min(4.5 * k, topW * 0.25), 1.8 * k, 3 * k, 0, 1, 0, 0, C.metal, 2);
  }
}

function writeRoof(o: PartSink, kind: number, x: number, H: number, z: number, w: number, d: number, crownH: number, s: StoreSpec, p: Pal, C: Common, k: number, main: boolean) {
  const y0 = H + 0.6 * k;
  const m = Math.min(w, d);
  switch (kind) {
    case ROOF.FLAT:
      o.box(MAT.METAL, x - w * 0.2, y0 + 0.9 * k, z - d * 0.1, Math.min(5 * k, w * 0.3), 1.8 * k, Math.min(4 * k, d * 0.3), 0, 1, 0, 0, C.metal, 1);
      o.box(MAT.WALL, x + w * 0.22, y0 + 1.6 * k, z - d * 0.18, Math.min(5 * k, w * 0.26), 3.2 * k, Math.min(4.5 * k, d * 0.3), 0, s.wall, WIN.BLANK, 1e4, p.wall, 1);
      break;
    case ROOF.GARDEN: {
      o.box(MAT.GREEN, x, y0 + 0.35 * k, z, w * 0.78, 0.7 * k, d * 0.7, 0, 0, 0, 0, C.green, 1);
      for (let i = 0; i < (main ? 3 : 1); i++) {
        const tx = x + (i - 1) * w * 0.26;
        const tz = z + (i % 2 ? -d * 0.18 : d * 0.12);
        o.cyl(MAT.WOOD, tx, y0 + 1.5 * k, tz, 0.5 * k, 1.8 * k, 0, 0, 0, 1, C.wood, 2);
        o.cyl(MAT.GREEN, tx, y0 + 3.6 * k, tz, 3.2 * k, 3.4 * k, 0, 0, 0, 0.12, C.green, 1);
      }
      break;
    }
    case ROOF.TERRACE:
      o.box(MAT.WOOD, x, y0 + 0.2 * k, z, w * 0.84, 0.4 * k, d * 0.74, 0, 0, 0, 0, C.wood, 1);
      o.box(MAT.GLASS, x, y0 + 0.9 * k, z + d * 0.37, w * 0.84, 1.2 * k, 0.12 * k, 0, 0, 0, 0, C.glass, 2);
      for (let side = -1; side <= 1; side += 2) {
        const px = x + side * w * 0.22;
        o.cyl(MAT.METAL, px, y0 + 1.7 * k, z + d * 0.05, 0.18 * k, 3 * k, 0, 0, 0, 1, C.metal, 2);
        o.cyl(MAT.AWNING, px, y0 + 3.5 * k, z + d * 0.05, 4 * k, 1.0 * k, 0, 0, 0, 0.05, side < 0 ? p.brand : p.accent, 1);
      }
      break;
    case ROOF.ANTENNA: {
      const ah = Math.min(crownH * 1.6, 14 * k);
      o.cyl(MAT.METAL, x, y0 + ah / 2, z, 0.55 * k, ah, 0, 0, 0, 0.4, C.metal, main ? 0 : 1);
      o.box(MAT.METAL, x, y0 + ah * 0.55, z, 3.2 * k, 0.25 * k, 0.25 * k, 0, 0, 0, 0, C.metal, 2);
      o.box(MAT.METAL, x, y0 + ah * 0.75, z, 2.2 * k, 0.25 * k, 0.25 * k, 0, 0, 0, 0, C.metal, 2);
      o.box(MAT.NEON, x, y0 + ah + 0.2 * k, z, 0.6 * k, 0.6 * k, 0.6 * k, 0, 2, 0, 0, C.red, 1);
      if (main) o.box(MAT.METAL, x, y0 + 1 * k, z, 2.6 * k, 2 * k, 2.6 * k, 0, 1, 0, 0, C.metal, 1);
      break;
    }
    case ROOF.BILLBOARD: {
      // rooftop billboard at the back of the roof, facing the home camera: the brand's sign plate, big
      const bw = Math.min(w * 0.8, 26 * k);
      const bh = bw / 4.87;
      const bz = z - d * 0.22;
      const leg = 1.6 * k;
      o.cyl(MAT.METAL, x - bw * 0.3, y0 + leg / 2, bz, 0.4 * k, leg, 0, 0, 0, 1, C.metal, 1);
      o.cyl(MAT.METAL, x + bw * 0.3, y0 + leg / 2, bz, 0.4 * k, leg, 0, 0, 0, 1, C.metal, 1);
      o.box(MAT.BILLBOARD, x, y0 + leg + bh / 2, bz, bw, bh, 0.5 * k, -0.3, 0, 0, 0, C.dark, 0);
      break;
    }
    case ROOF.DOME: {
      const dm = m * (main ? 0.55 : 0.8);
      o.cyl(MAT.TRIM, x, y0 + 1.0 * k, z, dm, 2.0 * k, 0, 0, 0, 1, p.trim, 0);
      o.cyl(MAT.METAL, x, y0 + 2.0 * k + 1.2 * k, z, dm, 2.4 * k, 0, 2, 0, 0.72, s.gold ? C.gold : C.metal, 0);
      o.cyl(MAT.METAL, x, y0 + 4.4 * k + 0.8 * k, z, dm * 0.72, 1.6 * k, 0, 2, 0, 0.25, s.gold ? C.gold : C.metal, 1);
      o.cyl(MAT.NEON, x, y0 + 6.0 * k + 0.8 * k, z, 0.3 * k, 1.6 * k, 0, 0, 0, 0.3, C.gold, 2);
      break;
    }
    case ROOF.WATER_TOWER: {
      const tx = x + (main ? w * 0.18 : 0);
      const tz = z - d * 0.1;
      const leg = 2.6 * k;
      for (let i = 0; i < 4; i++) o.cyl(MAT.METAL, tx + (i & 1 ? 1.3 : -1.3) * k, y0 + leg / 2, tz + (i & 2 ? 1.3 : -1.3) * k, 0.28 * k, leg, 0, 0, 0, 1, C.dark, 2);
      o.cyl(MAT.WOOD, tx, y0 + leg + 1.8 * k, tz, 4.2 * k, 3.6 * k, 0, 1, 0, 1, C.wood, 0);
      o.cyl(MAT.METAL, tx, y0 + leg + 3.6 * k + 0.7 * k, tz, 4.6 * k, 1.4 * k, 0, 0, 0, 0, C.dark, 1);
      if (main) o.box(MAT.METAL, x - w * 0.22, y0 + 0.9 * k, z + d * 0.1, Math.min(4 * k, w * 0.25), 1.8 * k, 3 * k, 0, 1, 0, 0, C.metal, 2);
      break;
    }
    case ROOF.DISHES:
      for (let i = 0; i < (main ? 3 : 2); i++) {
        const dx = x + (i - (main ? 1 : 0.5)) * Math.min(4.2 * k, w * 0.35);
        o.cyl(MAT.METAL, dx, y0 + 0.8 * k, z, 0.3 * k, 1.6 * k, 0, 0, 0, 1, C.metal, 2);
        o.cyl(MAT.METAL, dx, y0 + 2.2 * k, z + 0.3 * k, 3 * k, 0.35 * k, 0.85, 2, 0, 0.55, C.cream, 1);
      }
      break;
    case ROOF.SOLAR:
      for (let i = 0; i < 3; i++) o.box(MAT.SOLAR, x, y0 + 0.9 * k, z + (i - 1) * d * 0.22, w * 0.8, 0.2 * k, d * 0.16, -0.38, 0, 0, 0, C.solar, 1);
      break;
    case ROOF.SAWTOOTH:
      for (let i = 0; i < 3; i++) o.box(MAT.METAL, x, y0 + 1.4 * k, z + (i - 1) * d * 0.28, w * 0.92, 0.35 * k, d * 0.3, -0.42, 3, 0, 0, i === 1 ? p.brand : C.metal, 0);
      break;
    case ROOF.SPIRE: {
      const dm = m * 0.42;
      o.box(MAT.WALL, x, y0 + 1.6 * k, z, dm, 3.2 * k, dm, 0, s.wall, WIN.BLANK, 1e4, p.wall, 0);
      o.cyl(MAT.METAL, x, y0 + 3.2 * k + 2.2 * k, z, dm * 0.7, 4.4 * k, 0, 2, 0, 0.35, s.gold ? C.gold : C.metal, 0);
      o.cyl(MAT.NEON, x, y0 + 7.6 * k + 4 * k, z, 0.45 * k, 8 * k, 0, 0, 0, 0.05, C.gold, 1);
      break;
    }
  }
}

/** most parts one building can write (instanced slots per building) */
export const MAX_BOX = 64;
export const MAX_CYL = 16;

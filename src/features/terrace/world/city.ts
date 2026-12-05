import * as THREE from "three";
import { rng, type DomeInfo, type Quality, type WorldUniforms } from "./shared";
import { waterMaterial, worldMaterial } from "./materials";

/**
 * The 360° city around the dome (1 unit ≈ 5 m):
 *   island plaza + waterfront promenade (trees, lamps) -> the bay -> city blocks to the horizon on every side,
 *   the open sea toward the default camera (+x +z, so nothing ever stands in front of the dome), a suspension
 *   bridge across the bay, parks, a few landmark towers downtown (behind the dome), a skyline impostor ring.
 * Draw calls: land+near buildings 1, far buildings 1, water 1, trees 1, road light streaks 1, lamps 1, boats 1,
 * skyline ring 1.
 */
export type City = {
  group: THREE.Group;
  /** heights for the dome-facing exclusion (blimps) */
  island: number;
  bay: number;
  setQuality: (q: Quality) => void;
  setDaylight: (d: number) => void;
  setWeather: (wet: number, overcast: number) => void;
  update: (dt: number, t: number) => void;
  dispose: () => void;
};

/* ------------------------------------------------------------------ geometry builder */
class Geo {
  pos: number[] = [];
  nrm: number[] = [];
  col: number[] = [];
  win: number[] = [];
  idx: number[] = [];
  private c = new THREE.Color();
  quad(a: number[], b: number[], c: number[], d: number[], n: number[], col: string | THREE.Color, w: number[]) {
    const i = this.pos.length / 3;
    this.pos.push(...a, ...b, ...c, ...d);
    for (let k = 0; k < 4; k++) {
      this.nrm.push(n[0], n[1], n[2]);
      if (typeof col === "string") this.c.set(col);
      else this.c.copy(col);
      this.col.push(this.c.r, this.c.g, this.c.b);
      this.win.push(w[0], w[1], w[2], w[3]);
    }
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** axis box without the bottom face; roof colour separate */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, wall: string | THREE.Color, roof: string | THREE.Color, w: number[], top = true) {
    const nw = [-1, 0, 0, -1];
    if (top) this.quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0], roof, nw);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], wall, w);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], wall, w);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], wall, w);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], wall, w);
  }
  /** vertical prism (n sides) around (cx, cz), radius r0 at y0 -> r1 at y1, with a cap */
  prism(cx: number, cz: number, y0: number, y1: number, r0: number, r1: number, n: number, rot: number, wall: string | THREE.Color, roof: string | THREE.Color, w: number[], cap = true) {
    for (let i = 0; i < n; i++) {
      const a0 = rot + (i / n) * Math.PI * 2,
        a1 = rot + ((i + 1) / n) * Math.PI * 2,
        am = (a0 + a1) / 2;
      const p = (a: number, r: number, y: number) => [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
      const nn = [Math.cos(am), (r0 - r1) / Math.max(0.01, y1 - y0), Math.sin(am)];
      const l = Math.hypot(nn[0], nn[1], nn[2]);
      this.quad(p(a1, r0, y0), p(a0, r0, y0), p(a0, r1, y1), p(a1, r1, y1), [nn[0] / l, nn[1] / l, nn[2] / l], wall, w);
    }
    if (cap && r1 > 0.001) {
      for (let i = 0; i < n; i++) {
        const a0 = rot + (i / n) * Math.PI * 2,
          a1 = rot + ((i + 1) / n) * Math.PI * 2;
        const b = this.pos.length / 3;
        this.pos.push(cx, y1, cz, cx + Math.cos(a1) * r1, y1, cz + Math.sin(a1) * r1, cx + Math.cos(a0) * r1, y1, cz + Math.sin(a0) * r1);
        this.c.set(roof as string);
        if (roof instanceof THREE.Color) this.c.copy(roof);
        for (let k = 0; k < 3; k++) {
          this.nrm.push(0, 1, 0);
          this.col.push(this.c.r, this.c.g, this.c.b);
          this.win.push(-1, 0, 1, -1);
        }
        this.idx.push(b, b + 1, b + 2);
      }
    }
  }
  /** a flat disc / ring sector in the xz plane at y */
  ring(cx: number, cz: number, y: number, r0: number, r1: number, n: number, col: string) {
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2,
        a1 = ((i + 1) / n) * Math.PI * 2;
      this.quad([cx + Math.cos(a0) * r0, y, cz + Math.sin(a0) * r0], [cx + Math.cos(a1) * r0, y, cz + Math.sin(a1) * r0], [cx + Math.cos(a1) * r1, y, cz + Math.sin(a1) * r1], [cx + Math.cos(a0) * r1, y, cz + Math.sin(a0) * r1], [0, 1, 0], col, [-1, 0, 1, -1]);
    }
  }
  /** vertical band (outer wall of a ring) */
  wall(cx: number, cz: number, r: number, y0: number, y1: number, n: number, col: string) {
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2,
        a1 = ((i + 1) / n) * Math.PI * 2,
        am = (a0 + a1) / 2;
      this.quad([cx + Math.cos(a1) * r, y0, cz + Math.sin(a1) * r], [cx + Math.cos(a0) * r, y0, cz + Math.sin(a0) * r], [cx + Math.cos(a0) * r, y1, cz + Math.sin(a0) * r], [cx + Math.cos(a1) * r, y1, cz + Math.sin(a1) * r], [Math.cos(am), 0, Math.sin(am)], col, [-1, 0, 1, -1]);
    }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("aWin", new THREE.Float32BufferAttribute(this.win, 4));
    g.setIndex(this.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/* ------------------------------------------------------------------ palette */
const FACADES = ["#d9d4c9", "#c9c3b8", "#b9bec4", "#a7aeb6", "#e4ddd0", "#c7b9a4", "#9aa3ab", "#d6cbb8", "#8f979f", "#bfb3a0", "#cfd6dc", "#a39788", "#e8e4dc", "#7f8a94"];
const GLASS_FACADES = ["#6f8797", "#5d7688", "#8aa1b0", "#4e6576", "#7d93a3"];
const ROOFS = ["#5d6064", "#6b6e72", "#575a5e", "#73767a", "#4d5054"];
const SEA_DIR = Math.PI / 4; // toward the default iso camera

export const WATER_Y = -0.85;
export const ISLAND_Y = -0.26;
const LAND_Y = -0.3;

function angDist(a: number, b: number) {
  let d = Math.abs(a - b) % (Math.PI * 2);
  if (d > Math.PI) d = Math.PI * 2 - d;
  return d;
}

export function buildCity(dome: DomeInfo, u: WorldUniforms, quality: Quality): City {
  const group = new THREE.Group();
  group.name = "vt-world-city";
  const C = { x: dome.cx, z: dome.cz };
  const R = dome.R;
  const Ri = R + 9.5; // island radius (the entrance forecourt + promenade)
  const Rb = R + 19; // bay: mainland starts here
  const CELL = 9;
  const ROAD = 2.4;
  const SPAN = 168; // city radius
  const rand = rng(9031);
  const disposers: (() => void)[] = [];

  const shoreR = (a: number) => Rb + 3 * Math.sin(a * 3 + 0.7) + 2 * Math.sin(a * 5 + 2.1);
  const isSea = (x: number, z: number) => {
    const dx = x - C.x,
      dz = z - C.z;
    const r = Math.hypot(dx, dz);
    const a = Math.atan2(dz, dx);
    if (r < shoreR(a)) return true;
    // the open sea toward the camera: a wedge widening with distance
    const half = 0.62 + 0.3 * Math.min(1, Math.max(0, (r - Rb) / 90));
    return angDist(a, SEA_DIR) < half;
  };

  /* -------------------- land, blocks, buildings (near / far) -------------------- */
  const near = new Geo();
  const far = new Geo();
  const trees: { x: number; z: number; s: number; y: number }[] = [];
  const roadsX: [number, number, number][] = []; // z, x0, x1 (roads along x)
  const roadsZ: [number, number, number][] = []; // x, z0, z1
  const lamps: number[] = [];
  const beacons: number[] = [];

  // island: paved plaza, promenade ring, quay wall
  near.ring(C.x, C.z, ISLAND_Y, 0, Ri - 3.2, 72, "#b9b4aa");
  near.ring(C.x, C.z, ISLAND_Y + 0.005, Ri - 3.2, Ri - 2.9, 72, "#8d8b86");
  near.ring(C.x, C.z, ISLAND_Y, Ri - 2.9, Ri, 72, "#a59a88");
  near.wall(C.x, C.z, Ri, WATER_Y - 0.4, ISLAND_Y, 72, "#6f6a62");
  // promenade: trees + lamps (not across the entrance forecourt toward the camera)
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    if (angDist(a, SEA_DIR) < 0.42) continue;
    trees.push({ x: C.x + Math.cos(a) * (Ri - 1.6), z: C.z + Math.sin(a) * (Ri - 1.6), s: 0.8 + rand() * 0.35, y: ISLAND_Y });
  }
  for (let i = 0; i < 48; i++) {
    const a = ((i + 0.5) / 48) * Math.PI * 2;
    lamps.push(C.x + Math.cos(a) * (Ri - 0.35), ISLAND_Y + 0.75, C.z + Math.sin(a) * (Ri - 0.35));
  }

  // grid of blocks
  const n = Math.ceil(SPAN / CELL);
  const g0x = Math.round(C.x / CELL) * CELL,
    g0z = Math.round(C.z / CELL) * CELL;
  const land = new Map<string, boolean>();
  const key = (i: number, j: number) => `${i},${j}`;
  const cellLand = (i: number, j: number) => {
    const k = key(i, j);
    let v = land.get(k);
    if (v === undefined) {
      const x0 = g0x + i * CELL,
        z0 = g0z + j * CELL;
      // land only when all four corners are dry and inside the city radius
      v = true;
      for (const [x, z] of [
        [x0, z0],
        [x0 + CELL, z0],
        [x0, z0 + CELL],
        [x0 + CELL, z0 + CELL],
      ])
        if (isSea(x, z) || Math.hypot(x - C.x, z - C.z) > SPAN) v = false;
      land.set(k, v);
    }
    return v;
  };

  const facade = new THREE.Color();
  const roof = new THREE.Color();
  let landmarkCells = new Set<string>();
  // landmark towers downtown (behind the dome, away from the camera)
  const landmarks: { a: number; r: number; kind: number; h: number }[] = [
    { a: Math.PI + Math.PI / 4, r: 54, kind: 0, h: 64 },
    { a: Math.PI + 0.35, r: 50, kind: 1, h: 50 },
    { a: Math.PI + 1.25, r: 60, kind: 2, h: 56 },
    { a: Math.PI - 0.1, r: 74, kind: 3, h: 44 },
    { a: Math.PI + 1.75, r: 82, kind: 4, h: 78 },
    { a: Math.PI + 0.85, r: 98, kind: 1, h: 46 },
  ];
  const landmarkAt: Map<string, (typeof landmarks)[number]> = new Map();
  for (const L of landmarks) {
    const x = C.x + Math.cos(L.a) * L.r,
      z = C.z + Math.sin(L.a) * L.r;
    const i = Math.floor((x - g0x) / CELL),
      j = Math.floor((z - g0z) / CELL);
    landmarkAt.set(key(i, j), L);
  }
  landmarkCells = new Set(landmarkAt.keys());

  for (let i = -n - 1; i <= n; i++) {
    for (let j = -n - 1; j <= n; j++) {
      if (!cellLand(i, j)) continue;
      const x0 = g0x + i * CELL,
        z0 = g0z + j * CELL;
      const x1 = x0 + CELL,
        z1 = z0 + CELL;
      const cx = (x0 + x1) / 2,
        cz = (z0 + z1) / 2;
      const r = Math.hypot(cx - C.x, cz - C.z);
      const a = Math.atan2(cz - C.z, cx - C.x);
      const G = r < 92 ? near : far;
      // land slab (asphalt = the roads between blocks)
      G.box(x0, WATER_Y - 0.4, z0, x1, LAND_Y, z1, "#4a4c50", "#3d3f43", [-1, 0, 1, -1]);
      // roads: light streaks + lamps along the cell's -x / -z edges when the neighbour is land too
      if (cellLand(i - 1, j)) roadsZ.push([x0, z0, z1]);
      if (cellLand(i, j - 1)) roadsX.push([z0, x0, x1]);
      if (r < 120 && (i + j) % 2 === 0) lamps.push(x0 + 0.3, LAND_Y + 0.7, z0 + 0.3);
      // waterfront promenade where the block faces the bay: trees
      const shore = !cellLand(i + 1, j) || !cellLand(i - 1, j) || !cellLand(i, j + 1) || !cellLand(i, j - 1);
      const bx0 = x0 + ROAD / 2,
        bz0 = z0 + ROAD / 2,
        bx1 = x1 - ROAD / 2,
        bz1 = z1 - ROAD / 2;
      const behind = angDist(a, SEA_DIR + Math.PI); // 0 = straight behind the dome (downtown)
      const lm = landmarkAt.get(key(i, j));
      const park = !lm && (rand() < (r < 70 ? 0.1 : 0.06) || (shore && rand() < 0.25 && r < 80));
      // sidewalk / park slab
      G.box(bx0, LAND_Y, bz0, bx1, LAND_Y + 0.06, bz1, park ? "#56704a" : "#8c8a85", park ? "#5f7d4f" : "#a19d95", [-1, 0, 1, -1]);
      const top = LAND_Y + 0.06;
      if (park) {
        const k = r < 92 ? 9 : 4;
        for (let t = 0; t < k; t++) trees.push({ x: bx0 + 0.6 + rand() * (bx1 - bx0 - 1.2), z: bz0 + 0.6 + rand() * (bz1 - bz0 - 1.2), s: 0.8 + rand() * 0.6, y: top });
        continue;
      }
      if (shore) for (let t = 0; t < 3; t++) trees.push({ x: bx0 + 0.4 + rand() * (bx1 - bx0 - 0.8), z: bz0 + 0.4 + rand() * 0.6, s: 0.7 + rand() * 0.3, y: top });
      if (lm) {
        landmark(G, lm, (bx0 + bx1) / 2, (bz0 + bz1) / 2, top);
        continue;
      }
      // height profile: waterfront low, downtown (behind the dome) tall, far ring mid
      const down = Math.max(0, 1 - behind / 1.6);
      const ringK = r < 60 ? 0.55 : r < 110 ? 1 : 0.7;
      const shoreK = shore ? 0.55 : 1;
      const maxH = (5 + 26 * down * down + 9 * rand()) * ringK * shoreK;
      // subdivide the block into lots
      const split = rand();
      const lots: [number, number, number, number][] = [];
      const mx = bx0 + (bx1 - bx0) * (0.4 + rand() * 0.2),
        mz = bz0 + (bz1 - bz0) * (0.4 + rand() * 0.2);
      if (split < 0.3) lots.push([bx0, bz0, bx1, bz1]);
      else if (split < 0.55) lots.push([bx0, bz0, mx, bz1], [mx, bz0, bx1, bz1]);
      else if (split < 0.75) lots.push([bx0, bz0, bx1, mz], [bx0, mz, bx1, bz1]);
      else lots.push([bx0, bz0, mx, mz], [mx, bz0, bx1, mz], [bx0, mz, mx, bz1], [mx, mz, bx1, bz1]);
      for (const [lx0, lz0, lx1, lz1] of lots) {
        const s = 0.18 + rand() * 0.25;
        const h = Math.max(1.6, maxH * (0.35 + rand() * 0.75));
        building(G, lx0 + s, lz0 + s, lx1 - s, lz1 - s, top, h, r);
      }
    }
  }

  function building(G: Geo, x0: number, z0: number, x1: number, z1: number, y0: number, h: number, r: number) {
    const glassy = h > 14 && rand() < 0.55;
    facade.set(glassy ? GLASS_FACADES[Math.floor(rand() * GLASS_FACADES.length)] : FACADES[Math.floor(rand() * FACADES.length)]);
    roof.set(ROOFS[Math.floor(rand() * ROOFS.length)]);
    const seed = rand() * 100;
    const lit = 0.25 + rand() * 0.45;
    const fh = glassy ? 0.72 : 0.62 + rand() * 0.18;
    const style = glassy ? (rand() < 0.6 ? 1 : 2) : rand() < 0.75 ? 0 : 2;
    const w = [seed, lit, fh, style];
    const detail = r < 92;
    if (h > 9 && detail && rand() < 0.6) {
      // podium + tower (+ set-back crown)
      const ph = 1.4 + rand() * 1.6;
      G.box(x0, y0, z0, x1, y0 + ph, z1, facade.clone().multiplyScalar(0.92), roof, [seed + 3, lit, 0.7, 0]);
      const ix = (x1 - x0) * (0.12 + rand() * 0.12),
        iz = (z1 - z0) * (0.12 + rand() * 0.12);
      G.box(x0 + ix, y0 + ph, z0 + iz, x1 - ix, y0 + h, z1 - iz, facade, roof, w);
      if (rand() < 0.5) {
        const jx = (x1 - x0) * 0.28,
          jz = (z1 - z0) * 0.28;
        G.box(x0 + jx, y0 + h, z0 + jz, x1 - jx, y0 + h + 1.2 + rand() * 2, z1 - jz, facade, roof, w);
      }
    } else {
      G.box(x0, y0, z0, x1, y0 + h, z1, facade, roof, w);
    }
    // rooftop plant on mid/high-rises (near ring only)
    if (detail && h > 4 && rand() < 0.55) {
      const cx = x0 + (x1 - x0) * (0.3 + rand() * 0.4),
        cz = z0 + (z1 - z0) * (0.3 + rand() * 0.4);
      G.box(cx - 0.35, y0 + h, cz - 0.3, cx + 0.35, y0 + h + 0.35, cz + 0.3, "#7c8086", "#8a8e94", [-1, 0, 1, -1]);
    }
  }

  function landmark(G: Geo, L: (typeof landmarks)[number], cx: number, cz: number, y0: number) {
    const seed = L.kind * 17 + 3;
    const led = "#7fe3d6";
    if (L.kind === 0) {
      // tapered glass obelisk with a lit crown and a spire
      G.prism(cx, cz, y0, y0 + L.h, 3.2, 1.6, 4, Math.PI / 4, "#6d8698", "#4d5054", [seed, 0.55, 0.72, 1]);
      G.prism(cx, cz, y0 + L.h, y0 + L.h + 1.2, 1.62, 1.5, 4, Math.PI / 4, led, led, [0, 0, 1, 5]);
      G.prism(cx, cz, y0 + L.h + 1.2, y0 + L.h + 10, 0.25, 0.02, 4, Math.PI / 4, "#c9ced3", "#c9ced3", [-1, 0, 1, -1]);
    } else if (L.kind === 1) {
      // round glass tower with banded crown
      G.prism(cx, cz, y0, y0 + L.h, 2.8, 2.8, 16, 0, "#7d93a3", "#4d5054", [seed, 0.5, 0.72, 1]);
      G.prism(cx, cz, y0 + L.h, y0 + L.h + 0.5, 2.82, 2.82, 16, 0, "#f2c06b", "#3f4246", [0, 0, 1, 5]);
      G.prism(cx, cz, y0 + L.h + 0.5, y0 + L.h + 3, 2.2, 1.6, 16, 0, "#7d93a3", "#55585c", [seed + 1, 0.5, 0.72, 1]);
    } else if (L.kind === 2) {
      // art-deco stepped tower
      let w = 3.4,
        y = y0;
      const hs = [0.42, 0.24, 0.16, 0.1];
      for (const k of hs) {
        const hh = L.h * k;
        G.box(cx - w, y, cz - w, cx + w, y + hh, cz + w, "#d8cdb6", "#6b6e72", [seed, 0.5, 0.66, 0]);
        G.box(cx - w - 0.03, y + hh - 0.25, cz - w - 0.03, cx + w + 0.03, y + hh, cz + w + 0.03, "#f2c06b", "#6b6e72", [0, 0, 1, 5]);
        y += hh;
        w *= 0.74;
      }
      G.prism(cx, cz, y, y + 8, 0.6, 0.02, 4, Math.PI / 4, "#d8cdb6", "#d8cdb6", [-1, 0, 1, -1]);
    } else if (L.kind === 3) {
      // twin towers with a sky bridge
      for (const s of [-1, 1]) G.box(cx + s * 2.2 - 1.5, y0, cz - 1.8, cx + s * 2.2 + 1.5, y0 + L.h, cz + 1.8, "#5d7688", "#4d5054", [seed + s, 0.5, 0.72, 2]);
      G.box(cx - 0.7, y0 + L.h * 0.6, cz - 0.6, cx + 0.7, y0 + L.h * 0.6 + 1.2, cz + 0.6, led, led, [0, 0, 1, 5]);
    } else {
      // TV / observation tower
      G.prism(cx, cz, y0, y0 + L.h, 1.6, 0.55, 8, 0, "#c7c9cc", "#c7c9cc", [-1, 0, 1, -1]);
      G.prism(cx, cz, y0 + L.h * 0.72, y0 + L.h * 0.72 + 2.6, 3.2, 3.2, 16, 0, "#3e5566", "#55585c", [seed, 0.8, 0.65, 1]);
      G.prism(cx, cz, y0 + L.h * 0.72 + 2.6, y0 + L.h * 0.72 + 2.9, 3.25, 3.25, 16, 0, led, led, [0, 0, 1, 5]);
      G.prism(cx, cz, y0 + L.h, y0 + L.h + 9, 0.3, 0.02, 6, 0, "#e5e7ea", "#e5e7ea", [-1, 0, 1, -1]);
    }
    beacons.push(cx, y0 + L.h + 0.6, cz);
  }
  void landmarkCells;

  /* -------------------- bridge across the bay (screen-left of the dome) -------------------- */
  {
    const a = SEA_DIR + Math.PI / 2;
    const ux = Math.cos(a),
      uz = Math.sin(a);
    const vx = -uz,
      vz = ux;
    const s0 = Ri - 1.5,
      s1 = shoreR(a) + 8;
    const deckY = 0.9;
    const W = 1.5;
    const P = (s: number, t: number, y: number) => [C.x + ux * s + vx * t, y, C.z + uz * s + vz * t];
    const seg = 24;
    for (let k = 0; k < seg; k++) {
      const sa = s0 + ((s1 - s0) * k) / seg,
        sb = s0 + ((s1 - s0) * (k + 1)) / seg;
      // deck rises from the island, arches over the bay
      const yA = ISLAND_Y + (deckY - ISLAND_Y) * Math.sin((Math.PI * (k / seg)) ** 1) ** 0.35,
        yB = ISLAND_Y + (deckY - ISLAND_Y) * Math.sin((Math.PI * ((k + 1) / seg)) ** 1) ** 0.35;
      near.quad(P(sa, -W, yA), P(sa, W, yA), P(sb, W, yB), P(sb, -W, yB), [0, 1, 0], "#5a5d62", [-1, 0, 1, -1]);
      near.quad(P(sa, W, yA - 0.35), P(sb, W, yB - 0.35), P(sb, W, yB), P(sa, W, yA), [vx, 0, vz], "#8f9398", [-1, 0, 1, -1]);
      near.quad(P(sb, -W, yB - 0.35), P(sa, -W, yA - 0.35), P(sa, -W, yA), P(sb, -W, yB), [-vx, 0, -vz], "#8f9398", [-1, 0, 1, -1]);
      // light strips along both edges
      near.quad(P(sa, W, yA), P(sb, W, yB), P(sb, W - 0.08, yB + 0.06), P(sa, W - 0.08, yA + 0.06), [0, 1, 0], "#ffd9a0", [0, 0, 1, 5]);
      near.quad(P(sb, -W, yB), P(sa, -W, yA), P(sa, -W + 0.08, yA + 0.06), P(sb, -W + 0.08, yB + 0.06), [0, 1, 0], "#ffd9a0", [0, 0, 1, 5]);
    }
    // two pylons + suspension cables
    const towers = [s0 + (s1 - s0) * 0.3, s0 + (s1 - s0) * 0.7];
    const TH = 9;
    for (const s of towers) {
      for (const t of [-W - 0.2, W + 0.2]) {
        const [x, , z] = P(s, t, 0);
        near.box(x - 0.22, WATER_Y, z - 0.22, x + 0.22, deckY + TH, z + 0.22, "#d7dadd", "#d7dadd", [-1, 0, 1, -1]);
      }
      const [xa, , za] = P(s, -W - 0.2, 0);
      const [xb, , zb] = P(s, W + 0.2, 0);
      // cross beam
      near.box(Math.min(xa, xb) - 0.2, deckY + TH - 0.6, Math.min(za, zb) - 0.2, Math.max(xa, xb) + 0.2, deckY + TH - 0.2, Math.max(za, zb) + 0.2, "#d7dadd", "#d7dadd", [-1, 0, 1, -1]);
      beacons.push(xa, deckY + TH + 0.1, za, xb, deckY + TH + 0.1, zb);
    }
    // main cables: catenary between the pylon tops and the deck ends
    const cable = (t: number) => {
      const pts: number[][] = [];
      const anchors = [s0 + 1, towers[0], towers[1], s1 - 1];
      for (let k = 0; k < 3; k++) {
        const sa = anchors[k],
          sb = anchors[k + 1];
        const ya = k === 0 ? deckY : deckY + TH - 0.3,
          yb = k === 2 ? deckY : deckY + TH - 0.3;
        for (let q = 0; q <= 10; q++) {
          const f = q / 10;
          const sag = k === 1 ? 4.5 * 4 * f * (1 - f) : 0;
          pts.push(P(sa + (sb - sa) * f, t, ya + (yb - ya) * f - sag));
        }
      }
      for (let q = 0; q < pts.length - 1; q++) {
        const p0 = pts[q],
          p1 = pts[q + 1];
        near.quad([p0[0], p0[1] - 0.06, p0[2]], [p1[0], p1[1] - 0.06, p1[2]], [p1[0], p1[1] + 0.06, p1[2]], [p0[0], p0[1] + 0.06, p0[2]], [vx, 0, vz], "#e8eaec", [-1, 0, 1, -1]);
        near.quad([p1[0], p1[1] - 0.06, p1[2]], [p0[0], p0[1] - 0.06, p0[2]], [p0[0], p0[1] + 0.06, p0[2]], [p1[0], p1[1] + 0.06, p1[2]], [-vx, 0, -vz], "#e8eaec", [-1, 0, 1, -1]);
        // hangers every other point on the main span
        if (q > 10 && q < 21 && q % 2 === 0) {
          const yd = deckY;
          near.quad([p0[0] - 0.03 * ux, yd, p0[2] - 0.03 * uz], [p0[0] + 0.03 * ux, yd, p0[2] + 0.03 * uz], [p0[0] + 0.03 * ux, p0[1], p0[2] + 0.03 * uz], [p0[0] - 0.03 * ux, p0[1], p0[2] - 0.03 * uz], [vx, 0, vz], "#d0d3d6", [-1, 0, 1, -1]);
        }
      }
    };
    cable(W + 0.2);
    cable(-W - 0.2);
    for (let k = 0; k <= 12; k++) {
      const s = s0 + ((s1 - s0) * k) / 12;
      lamps.push(...P(s, W - 0.1, deckY + 0.55), ...P(s, -W + 0.1, deckY + 0.55));
    }
  }

  /* -------------------- meshes -------------------- */
  const matNear = worldMaterial(u, { windows: true, cloudShadows: quality !== "low", name: "vt-world-city" });
  const nearMesh = new THREE.Mesh(near.build(), matNear);
  nearMesh.name = "world-city-near";
  nearMesh.matrixAutoUpdate = false;
  const farMesh = new THREE.Mesh(far.build(), matNear);
  farMesh.name = "world-city-far";
  farMesh.matrixAutoUpdate = false;
  group.add(nearMesh, farMesh);
  disposers.push(() => (nearMesh.geometry.dispose(), farMesh.geometry.dispose(), matNear.dispose()));

  // water: one big disc under everything
  const waterMat = waterMaterial(u, quality === "low");
  const water = new THREE.Mesh(new THREE.CircleGeometry(300, 96).rotateX(-Math.PI / 2).translate(C.x, WATER_Y, C.z), waterMat);
  water.name = "world-water";
  water.matrixAutoUpdate = false;
  group.add(water);
  disposers.push(() => (water.geometry.dispose(), waterMat.dispose()));

  // trees: one instanced mesh (trunk + two canopy blobs)
  const treeGeo = (() => {
    const parts: THREE.BufferGeometry[] = [];
    const paint = (geo: THREE.BufferGeometry, hex: string) => {
      const c = new THREE.Color(hex);
      const n = geo.attributes.position.count;
      const a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
      geo.setAttribute("color", new THREE.BufferAttribute(a, 3));
      return geo.index ? geo.toNonIndexed() : geo;
    };
    parts.push(paint(new THREE.CylinderGeometry(0.06, 0.09, 0.7, 5).translate(0, 0.35, 0), "#5b4636"));
    parts.push(paint(new THREE.IcosahedronGeometry(0.55, 0).scale(1, 1.15, 1).translate(0, 1.05, 0), "#4f7a3d"));
    parts.push(paint(new THREE.IcosahedronGeometry(0.38, 0).translate(0.18, 1.5, 0.06), "#5d8a46"));
    const pos: number[] = [],
      nrm: number[] = [],
      col: number[] = [];
    for (const p of parts) {
      p.computeVertexNormals();
      pos.push(...(p.attributes.position.array as Float32Array));
      nrm.push(...(p.attributes.normal.array as Float32Array));
      col.push(...(p.attributes.color.array as Float32Array));
      p.dispose();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    return g;
  })();
  const treeMat = worldMaterial(u, { windows: false, cloudShadows: quality !== "low", name: "vt-world-trees", roughness: 0.92 });
  const treeMesh = new THREE.InstancedMesh(treeGeo, treeMat, trees.length);
  treeMesh.name = "world-trees";
  {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const c = new THREE.Color();
    trees.forEach((t, i) => {
      e.set(0, rand() * Math.PI * 2, 0);
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(t.x, t.y, t.z), q, new THREE.Vector3(t.s, t.s * (0.9 + rand() * 0.3), t.s));
      treeMesh.setMatrixAt(i, m);
      c.setHSL(0.24 + rand() * 0.08, 0.35 + rand() * 0.2, 0.75 + rand() * 0.35);
      treeMesh.setColorAt(i, c);
    });
    treeMesh.instanceMatrix.needsUpdate = true;
    treeMesh.computeBoundingSphere();
  }
  group.add(treeMesh);
  disposers.push(() => (treeGeo.dispose(), treeMat.dispose(), treeMesh.dispose()));

  /* -------------------- road light streaks (night; no visible cars) -------------------- */
  const streakGeo = (() => {
    const pos: number[] = [];
    const ax: number[] = []; // along-road coordinate offset + direction flag
    const idx: number[] = [];
    const y = LAND_Y + 0.02;
    const w = ROAD * 0.36;
    const add = (a: number[], b: number[], c: number[], d: number[], along: number[], axis: number) => {
      const i = pos.length / 3;
      pos.push(...a, ...b, ...c, ...d);
      for (let k = 0; k < 4; k++) ax.push(along[k], axis);
      idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    };
    for (const [z, x0, x1] of roadsX) add([x0, y, z - w], [x1, y, z - w], [x1, y, z + w], [x0, y, z + w], [x0, x1, x1, x0], 0);
    for (const [x, z0, z1] of roadsZ) add([x - w, y, z0], [x + w, y, z0], [x + w, y, z1], [x - w, y, z1], [z0, z0, z1, z1], 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aRoad", new THREE.Float32BufferAttribute(ax, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
  })();
  const streakMat = new THREE.ShaderMaterial({
    uniforms: { uTime: u.uTime, uNight: u.uNight, uWet: u.uWet, ...THREE.UniformsLib.fog },
    vertexShader: /* glsl */ `
      attribute vec2 aRoad; varying vec2 vRoad; varying vec3 vP;
      #include <fog_pars_vertex>
      void main() {
        vRoad = aRoad; vP = position;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uNight; uniform float uWet; varying vec2 vRoad; varying vec3 vP;
      #include <fog_pars_fragment>
      float h1(float x) { return fract(sin(x * 91.17) * 43758.5); }
      void main() {
        float along = vRoad.x;
        float across = vRoad.y < 0.5 ? vP.z : vP.x;
        float lane = fract(across / 9.0 + 0.5) - 0.5;
        float side = step(0.0, lane);
        float dir = side * 2.0 - 1.0;
        float laneId = floor(across / 9.0 + 0.5) * 2.0 + side;
        float speed = 2.2 + h1(laneId) * 1.6;
        float s = along * 0.09 + dir * uTime * speed * 0.09 + h1(laneId + 7.0) * 10.0;
        float k = floor(s);
        float f = fract(s);
        float on = step(0.45, h1(k + laneId * 13.0));
        float tail = dir > 0.0 ? f : 1.0 - f;
        float streak = on * pow(tail, 7.0) * smoothstep(1.0, 0.96, tail);
        float edge = 1.0 - smoothstep(0.08, 0.13, abs(abs(lane) * 9.0 - 0.42));
        vec3 col = side > 0.5 ? vec3(1.0, 0.86, 0.62) : vec3(1.0, 0.18, 0.12);
        float a = streak * edge * (0.25 + 0.75 * uNight) * (1.0 + 0.6 * uWet);
        gl_FragColor = vec4(col * a * 1.6, a);
        #include <fog_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: true,
  });
  const streaks = new THREE.Mesh(streakGeo, streakMat);
  streaks.name = "world-road-streaks";
  streaks.renderOrder = 2;
  streaks.matrixAutoUpdate = false;
  group.add(streaks);
  disposers.push(() => (streakGeo.dispose(), streakMat.dispose()));

  /* -------------------- lamps + aviation beacons (one Points draw) -------------------- */
  const lampGeo = new THREE.BufferGeometry();
  const lp = [...lamps, ...beacons];
  const kind = new Float32Array(lp.length / 3);
  kind.fill(0, 0, lamps.length / 3);
  kind.fill(1, lamps.length / 3);
  lampGeo.setAttribute("position", new THREE.Float32BufferAttribute(lp, 3));
  lampGeo.setAttribute("aKind", new THREE.BufferAttribute(kind, 1));
  lampGeo.computeBoundingSphere();
  const lampMat = new THREE.ShaderMaterial({
    uniforms: { uTime: u.uTime, uNight: u.uNight, uViewH: { value: 900 }, ...THREE.UniformsLib.fog },
    vertexShader: /* glsl */ `
      attribute float aKind; uniform float uViewH; uniform float uTime; varying float vKind; varying float vBlink;
      #include <fog_pars_vertex>
      void main() {
        vKind = aKind;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        float s = aKind > 0.5 ? 1.1 : 0.55;
        float px = projectionMatrix[3][3] > 0.5 ? s * projectionMatrix[1][1] * uViewH * 0.5 : s * projectionMatrix[1][1] * uViewH * 0.5 / max(0.1, -mvPosition.z);
        gl_PointSize = clamp(px, 1.5, 28.0);
        vBlink = aKind > 0.5 ? step(0.8, fract(uTime * 0.7 + position.x * 0.13)) : 1.0;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uNight; varying float vKind; varying float vBlink;
      #include <fog_pars_fragment>
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float core = smoothstep(1.0, 0.0, d);
        core = core * core;
        vec3 col = vKind > 0.5 ? vec3(1.0, 0.16, 0.1) : vec3(1.0, 0.8, 0.5);
        float a = core * (vKind > 0.5 ? vBlink * (0.35 + 0.65 * uNight) : uNight);
        if (a < 0.01) discard;
        gl_FragColor = vec4(col * a * 1.4, a);
        #include <fog_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: true,
  });
  const lampPts = new THREE.Points(lampGeo, lampMat);
  lampPts.name = "world-lamps";
  lampPts.renderOrder = 3;
  lampPts.matrixAutoUpdate = false;
  group.add(lampPts);
  disposers.push(() => (lampGeo.dispose(), lampMat.dispose()));
  lampPts.onBeforeRender = (r) => {
    lampMat.uniforms.uViewH.value = r.getDrawingBufferSize(_sz).y;
  };

  /* -------------------- boats in the open sea -------------------- */
  const boatGeo = (() => {
    const b = new Geo();
    // hull (white), deck (teak), cabin (white), dark windows band
    b.prism(0, 0, -0.18, 0.12, 0.42, 0.5, 6, 0, "#eef0f2", "#b89a74", [-1, 0, 1, -1]);
    b.box(-0.55, 0.12, -0.22, 0.25, 0.42, 0.22, "#f4f5f6", "#e2e4e6", [-1, 0, 1, -1]);
    b.box(-0.5, 0.26, -0.225, 0.2, 0.34, 0.225, "#2c3a46", "#2c3a46", [-1, 0, 1, -1]);
    const g = b.build();
    g.scale(2.2, 1.6, 1.6);
    return g;
  })();
  const boatCount = 9;
  const boatMat = worldMaterial(u, { windows: false, cloudShadows: false, name: "vt-world-boats", roughness: 0.5 });
  const boats = new THREE.InstancedMesh(boatGeo, boatMat, boatCount);
  boats.name = "world-boats";
  boats.frustumCulled = false;
  const boatState = Array.from({ length: boatCount }, (_, i) => ({ r: Ri + 10 + rand() * 50, a: SEA_DIR + (rand() - 0.5) * 1.1, w: (rand() < 0.5 ? -1 : 1) * (0.004 + rand() * 0.006), ph: rand() * 6, i }));
  const _m = new THREE.Matrix4();
  const _p = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3(1, 1, 1);
  const _e = new THREE.Euler();
  const _sz = new THREE.Vector2();
  const _dayWater = new THREE.Color("#1f6584");
  function placeBoats(t: number) {
    for (const b of boatState) {
      const a = b.a + Math.sin(t * b.w + b.ph) * 0.35;
      _p.set(C.x + Math.cos(a) * b.r, WATER_Y + 0.02 + Math.sin(t * 1.3 + b.ph) * 0.03, C.z + Math.sin(a) * b.r);
      const heading = a + (Math.cos(t * b.w + b.ph) * b.w > 0 ? Math.PI / 2 : -Math.PI / 2);
      _e.set(Math.sin(t * 1.1 + b.ph) * 0.03, -heading, Math.sin(t * 0.9 + b.ph) * 0.04);
      _q.setFromEuler(_e);
      _m.compose(_p, _q, _s);
      boats.setMatrixAt(b.i, _m);
    }
    boats.instanceMatrix.needsUpdate = true;
  }
  placeBoats(0);
  group.add(boats);
  disposers.push(() => (boatGeo.dispose(), boatMat.dispose(), boats.dispose()));

  /* -------------------- skyline impostor ring at the horizon -------------------- */
  const ringGeo = new THREE.CylinderGeometry(SPAN + 6, SPAN + 6, 40, 128, 1, true).translate(C.x, LAND_Y + 20, C.z);
  const ringMat = new THREE.ShaderMaterial({
    uniforms: { uNight: u.uNight, uHorizon: u.uHorizon, uCx: { value: new THREE.Vector2(C.x, C.z) }, ...THREE.UniformsLib.fog },
    vertexShader: /* glsl */ `
      varying vec3 vP;
      #include <fog_pars_vertex>
      void main() { vP = position; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uNight; uniform vec3 uHorizon; uniform vec2 uCx; varying vec3 vP;
      #include <fog_pars_fragment>
      float h1(float x) { return fract(sin(x * 127.1) * 43758.5453); }
      void main() {
        float ang = atan(vP.z - uCx.y, vP.x - uCx.x);
        float y = vP.y - ${(LAND_Y).toFixed(2)};
        // the open sea: no skyline toward the camera
        float sea = smoothstep(0.9, 1.25, abs(mod(ang - ${SEA_DIR.toFixed(4)} + 3.14159, 6.28318) - 3.14159));
        float col = floor(ang * 160.0);
        float hb = (4.0 + 16.0 * pow(h1(col), 2.2) + 6.0 * h1(floor(ang * 23.0))) * sea;
        if (y > hb) discard;
        vec3 base = mix(uHorizon * 0.72, vec3(0.05, 0.07, 0.1), uNight);
        float wx = fract(ang * 160.0 * 4.0), wy = fract(y * 1.4);
        float win = step(0.35, wx) * step(wx, 0.75) * step(0.3, wy) * step(wy, 0.7) * step(0.55, h1(floor(ang * 640.0) + floor(y * 1.4) * 7.0));
        vec3 c = base + vec3(1.0, 0.75, 0.45) * win * uNight * 0.55;
        gl_FragColor = vec4(c, 1.0);
        #include <fog_fragment>
      }`,
    side: THREE.BackSide,
    fog: true,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.name = "world-skyline";
  ring.matrixAutoUpdate = false;
  group.add(ring);
  disposers.push(() => (ringGeo.dispose(), ringMat.dispose()));

  for (const o of group.children) o.updateMatrix();

  let q = quality;
  let day = 1;
  const applyQuality = () => {
    lampPts.visible = q !== "low" || day < 0.85;
    farMesh.visible = q !== "low";
    ring.visible = q !== "low";
    boats.visible = true;
  };
  applyQuality();

  return {
    group,
    island: Ri,
    bay: Rb,
    setQuality(next) {
      q = next;
      applyQuality();
    },
    setDaylight(d) {
      waterMat.color.set("#0a2232").lerp(_dayWater, d);
      waterMat.envMapIntensity = 0.12 + 0.28 * d;
      streaks.visible = d < 0.85;
      day = d;
      applyQuality();
    },
    setWeather(wet) {
      waterMat.roughness = 0.24 + wet * 0.06;
    },
    update(_dt, t) {
      placeBoats(t);
    },
    dispose() {
      group.removeFromParent();
      disposers.forEach((f) => f());
    },
  };
}

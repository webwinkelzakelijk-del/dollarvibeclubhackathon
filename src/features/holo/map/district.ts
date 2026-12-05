/**
 * H-2 — procedural VIBE TRIBE DISTRICT: coastline, river and road network around the Tribe Center.
 * Pure data (no three.js), deterministic for a given seed. World units are metres:
 * X = east, Z = south (north is -Z), the Tribe Center plaza is centred on the origin.
 *
 * Room grid: cell (x, y) spans X [(x-1)*CELL, x*CELL] and Z [(y-1)*CELL, y*CELL]; the plaza is
 * cells (0,0)..(1,1), i.e. the square [-CELL, CELL]^2. Streets run on cell boundaries.
 */

export const CELL = 40;
/** half extent of the generated district (m) */
export const MAP_HALF = 2400;
/** radius of the dense room grid around the plaza (m) */
export const CORE_R = 520;

export type RoadClass = 0 | 1 | 2 | 3; // 0 arterial, 1 street, 2 lane, 3 coast/bank
export type Road = { cls: RoadClass; pts: Float32Array /* x,z pairs */; seed: number };
export type District = {
  roads: Road[];
  /** sea polygon (x,z pairs, closed) */
  sea: Float32Array;
  /** river polygon (left bank then right bank reversed) */
  river: Float32Array;
  /** returns true when (x, z) is under water */
  isWater: (x: number, z: number) => boolean;
  coastX: (z: number) => number;
  /** inside the dense room-grid core (rounded square around the Tribe Center) */
  inCore: (x: number, z: number) => boolean;
};

export function cellCenter(x: number, y: number): { x: number; z: number } {
  return { x: (x - 0.5) * CELL, z: (y - 0.5) * CELL };
}
export function worldToCell(x: number, z: number): { x: number; y: number } {
  return { x: Math.floor(x / CELL) + 1, y: Math.floor(z / CELL) + 1 };
}

// ---------- seeded noise ----------
export function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2(x: number, y: number, s: number): number {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export function vnoise(x: number, y: number, s = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, s);
  const b = hash2(xi + 1, yi, s);
  const c = hash2(xi, yi + 1, s);
  const d = hash2(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x: number, y: number, oct = 4, s = 0): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += vnoise(x, y, s + i * 17) * amp;
    norm += amp;
    amp *= 0.5;
    x *= 2.03;
    y *= 2.03;
  }
  return sum / norm;
}

// ---------- geometry helpers ----------
function catmull(ctrl: [number, number][], steps: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)];
    const p1 = ctrl[i];
    const p2 = ctrl[i + 1];
    const p3 = ctrl[Math.min(ctrl.length - 1, i + 2)];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(ctrl[ctrl.length - 1]);
  return out;
}

function distToPolyline(px: number, pz: number, pl: [number, number][]): { d: number; t: number } {
  let best = Infinity;
  let bt = 0;
  for (let i = 0; i < pl.length - 1; i++) {
    const [ax, az] = pl[i];
    const [bx, bz] = pl[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz || 1;
    let t = ((px - ax) * dx + (pz - az) * dz) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = ax + dx * t - px;
    const ez = az + dz * t - pz;
    const d = ex * ex + ez * ez;
    if (d < best) {
      best = d;
      bt = (i + t) / (pl.length - 1);
    }
  }
  return { d: Math.sqrt(best), t: bt };
}

/** Split a dense point list into runs where keep() holds; each run of >= 2 points becomes a road. */
function pushRuns(out: Road[], pts: [number, number][], cls: RoadClass, seed: number, keep: (x: number, z: number) => boolean) {
  let run: number[] = [];
  const flush = () => {
    if (run.length >= 4) out.push({ cls, pts: new Float32Array(run), seed });
    run = [];
  };
  for (const [x, z] of pts) {
    if (keep(x, z)) run.push(x, z);
    else flush();
  }
  flush();
}

/** Resample a polyline so consecutive points are at most `step` apart. */
function densify(pts: [number, number][], step: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let k = 0; k < n; k++) out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export function generateDistrict(opts: { seed?: number; lanes?: boolean; patchDensity?: number } = {}): District {
  const seed = opts.seed ?? 7;
  const rnd = mulberry32(seed);
  const lanes = opts.lanes ?? true;
  const E = MAP_HALF + 400;

  // ---------- water ----------
  const coastX = (z: number) => -1380 + (fbm(z * 0.0011 + 3.1, 0.5, 4, seed) - 0.5) * 620 + 420 * Math.exp(-(((z - 700) / 260) ** 2));
  const coast: [number, number][] = [];
  for (let z = -E; z <= E; z += 30) coast.push([coastX(z), z]);
  const sea: number[] = [];
  for (const [x, z] of coast) sea.push(x, z);
  sea.push(-E - 2000, E, -E - 2000, -E);

  const riverCtrl: [number, number][] = [
    [1650, -E],
    [1380, -1700],
    [1080, -1200],
    [620, -930],
    [120, -900],
    [-380, -960],
    [-820, -760],
    [coastX(-560) - 60, -560],
  ];
  const riverRaw = catmull(riverCtrl, 14);
  const riverC: [number, number][] = riverRaw.map(([x, z], i) => {
    const w = (fbm(i * 0.08, 9.3, 3, seed) - 0.5) * 90;
    return [x + w, z + w * 0.4];
  });
  const riverHalf = (t: number) => 34 + t * 46;
  const left: number[] = [];
  const right: number[] = [];
  const bankL: [number, number][] = [];
  const bankR: [number, number][] = [];
  for (let i = 0; i < riverC.length; i++) {
    const a = riverC[Math.max(0, i - 1)];
    const b = riverC[Math.min(riverC.length - 1, i + 1)];
    let nx = -(b[1] - a[1]);
    let nz = b[0] - a[0];
    const l = Math.hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
    const h = riverHalf(i / (riverC.length - 1));
    const [x, z] = riverC[i];
    left.push(x + nx * h, z + nz * h);
    right.push(x - nx * h, z - nz * h);
    bankL.push([x + nx * h, z + nz * h]);
    bankR.push([x - nx * h, z - nz * h]);
  }
  const river: number[] = [...left];
  for (let i = right.length - 2; i >= 0; i -= 2) river.push(right[i], right[i + 1]);

  const isSea = (x: number, z: number) => x < coastX(z);
  const isRiver = (x: number, z: number) => {
    const { d, t } = distToPolyline(x, z, riverC);
    return d < riverHalf(t) + 6;
  };
  const isWater = (x: number, z: number) => isSea(x, z) || isRiver(x, z);

  const roads: Road[] = [];
  // C-2: everything stays on the floating slab (its rim is MAP_HALF)
  const inMap = (x: number, z: number) => Math.abs(x) < MAP_HALF - 24 && Math.abs(z) < MAP_HALF - 24;

  // coast + river banks (glow lines)
  pushRuns(roads, densify(coast, 30), 3, 1, (x, z) => inMap(x, z));
  pushRuns(roads, bankL, 3, 2, (x, z) => !isSea(x - 20, z) && inMap(x, z));
  pushRuns(roads, bankR, 3, 3, (x, z) => !isSea(x - 20, z) && inMap(x, z));

  // ---------- core grid (room streets) ----------
  // rounded-square core (aligned with the grid) with a little noise
  const se = (a: number, p: number) => 1 / Math.pow(Math.abs(Math.cos(a)) ** p + Math.abs(Math.sin(a)) ** p, 1 / p);
  const coreR = (a: number) => CORE_R * 0.9 * se(a, 3.2) + (fbm(Math.cos(a) * 1.3 + 5, Math.sin(a) * 1.3 + 5, 3, seed) - 0.5) * 80;
  const inCore = (x: number, z: number) => Math.hypot(x, z) < coreR(Math.atan2(z, x));
  const inPlaza = (x: number, z: number) => Math.abs(x) < CELL - 0.5 && Math.abs(z) < CELL - 0.5;
  const K = Math.ceil((CORE_R + 60) / CELL);
  for (let k = -K; k <= K; k++) {
    const cls: RoadClass = k === 0 ? 0 : Math.abs(k) === 1 || k % 4 === 0 ? 1 : 2;
    if (cls === 2 && !lanes && Math.abs(k) > 6) continue;
    const v: [number, number][] = [];
    const h: [number, number][] = [];
    for (let s = -K * CELL; s <= K * CELL; s += CELL / 2) {
      v.push([k * CELL, s]);
      h.push([s, k * CELL]);
    }
    pushRuns(roads, v, cls, 10 + k, (x, z) => inCore(x, z) && !inPlaza(x, z));
    pushRuns(roads, h, cls, 40 + k, (x, z) => inCore(x, z) && !inPlaza(x, z));
  }

  // ---------- ring boulevards ----------
  const ring = (r0: number, amp: number, s: number, cls: RoadClass, from = 0, to = Math.PI * 2, shape = 2) => {
    const pts: [number, number][] = [];
    const n = Math.ceil(((to - from) * r0) / 25);
    for (let i = 0; i <= n; i++) {
      const a = from + ((to - from) * i) / n;
      const r = r0 * se(a, shape) + (fbm(Math.cos(a) * 1.7 + s, Math.sin(a) * 1.7 + s, 3, seed) - 0.5) * amp;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    pushRuns(roads, pts, cls, s, (x, z) => !isWater(x, z) && inMap(x, z));
  };
  ring(CORE_R * 0.9 + 70, 60, 21, 0, 0, Math.PI * 2, 3.2);
  ring(1260, 420, 33, 0, -2.2, 2.6);
  ring(1950, 560, 47, 1, -2.8, 2.9);

  // ---------- radial arterials ----------
  const radials = 8;
  for (let i = 0; i < radials; i++) {
    let a = (i / radials) * Math.PI * 2 + (rnd() - 0.5) * 0.6;
    if (i === 0) a = 0;
    const a0 = a;
    const r0 = CORE_R * 0.9 * se(a, 3.2) + 70;
    let x = Math.cos(a) * r0;
    let z = Math.sin(a) * r0;
    const pts: [number, number][] = [[x, z]];
    for (let s = 0; s < 260; s++) {
      if (inCore(x + Math.cos(a) * 15, z + Math.sin(a) * 15)) a = a0;
      // bounded deviation from the base bearing: curvy but always heading outwards
      a = a0 + (fbm(s * 0.035 + i * 7.3, i * 3.1, 3, seed) - 0.5) * 1.5;
      x += Math.cos(a) * 15;
      z += Math.sin(a) * 15;
      pts.push([x, z]);
      if (!inMap(x, z)) break;
    }
    pushRuns(roads, pts, 0, 100 + i, (px, pz) => !isSea(px, pz) && inMap(px, pz));
  }
  // main axes from the plaza through the core to the ring are already the k=0 streets (cls 0)

  // wandering collector roads (smooth random walks) for an organic, hand-grown look
  for (let i = 0, made = 0; made < 26 && i < 200; i++) {
    let x = (rnd() * 2 - 1) * MAP_HALF;
    let z = (rnd() * 2 - 1) * MAP_HALF;
    if (isWater(x, z) || Math.hypot(x, z) < CORE_R + 140) continue;
    let a = rnd() * Math.PI * 2;
    let turn = 0;
    const pts: [number, number][] = [[x, z]];
    const len = 40 + Math.floor(rnd() * 70);
    for (let s = 0; s < len; s++) {
      turn = turn * 0.9 + (rnd() - 0.5) * 0.05;
      a += turn;
      x += Math.cos(a) * 16;
      z += Math.sin(a) * 16;
      if (!inMap(x, z) || isWater(x, z) || inCore(x, z)) break;
      pts.push([x, z]);
    }
    if (pts.length < 12) continue;
    made++;
    pushRuns(roads, pts, made % 3 === 0 ? 1 : 2, 600 + i, () => true);
  }

  // coastal expressway
  const hw: [number, number][] = [];
  for (let z = -E; z <= E; z += 25) hw.push([coastX(z) + 110 + Math.sin(z * 0.002) * 30, z]);
  pushRuns(roads, hw, 0, 140, (x, z) => !isWater(x, z) && inMap(x, z) && !inCore(x, z));

  // ---------- neighbourhood patches (organic street grids, Voronoi-separated) ----------
  const seeds: { x: number; z: number; rot: number; sp: number; r: number }[] = [];
  const want = Math.round(64 * (opts.patchDensity ?? 1));
  for (let tries = 0; seeds.length < want && tries < 3000; tries++) {
    const x = (rnd() * 2 - 1) * MAP_HALF;
    const z = (rnd() * 2 - 1) * MAP_HALF;
    const r = Math.hypot(x, z);
    if (r < CORE_R + 160 || isWater(x, z)) continue;
    if (seeds.some((s) => Math.hypot(s.x - x, s.z - z) < 300)) continue;
    seeds.push({ x, z, rot: rnd() * Math.PI, sp: 52 + rnd() * 40, r: 320 + rnd() * 160 });
  }
  const nearest = (x: number, z: number) => {
    let bi = -1;
    let bd = Infinity;
    for (let i = 0; i < seeds.length; i++) {
      const d = (seeds[i].x - x) ** 2 + (seeds[i].z - z) ** 2;
      if (d < bd) {
        bd = d;
        bi = i;
      }
    }
    return bi;
  };
  seeds.forEach((p, si) => {
    const c = Math.cos(p.rot);
    const s = Math.sin(p.rot);
    const n = Math.ceil(p.r / p.sp);
    for (let dir = 0; dir < 2; dir++) {
      for (let i = -n; i <= n; i++) {
        const cls: RoadClass = i % 3 === 0 ? 1 : 2;
        if (cls === 2 && !lanes) continue;
        const pts: [number, number][] = [];
        for (let t = -p.r; t <= p.r; t += 18) {
          const lu = dir === 0 ? i * p.sp : t;
          const lv = dir === 0 ? t : i * p.sp;
          let x = p.x + lu * c - lv * s;
          let z = p.z + lu * s + lv * c;
          x += (fbm(x * 0.004, z * 0.004, 2, seed + 5) - 0.5) * 34;
          z += (fbm(x * 0.004 + 9, z * 0.004, 2, seed + 6) - 0.5) * 34;
          pts.push([x, z]);
        }
        // random dropout of whole blocks: break the line at a few crossings
        const drop = new Set<number>();
        for (let k = 0; k < pts.length; k++) if (k % Math.round(p.sp / 18) === 0 && rnd() < (cls === 2 ? 0.16 : 0.06)) drop.add(k);
        let gate = true;
        let idx = 0;
        pushRuns(roads, pts, cls, 200 + si * 50 + i, (x, z) => {
          if (drop.has(idx)) gate = !gate;
          else if (!gate && idx % Math.round(p.sp / 18) === 0) gate = true;
          idx++;
          if (!gate) return false;
          const rr = Math.hypot(x - p.x, z - p.z);
          const edge = p.r * (0.75 + fbm(x * 0.01, z * 0.01, 2, seed) * 0.5);
          return rr < edge && nearest(x, z) === si && !isWater(x, z) && !inCore(x, z) && Math.hypot(x, z) > CORE_R + 110 && inMap(x, z);
        });
      }
    }
  });

  return { roads, sea: new Float32Array(sea), river: new Float32Array(river), isWater, coastX, inCore };
}

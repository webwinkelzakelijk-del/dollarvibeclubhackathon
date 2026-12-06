/**
 * FLAGS — a small position-based cloth (Verlet integration + distance constraints), one per NEAR flag.
 *
 * Grid NX x NY particles (16 x 10), particle k = j * NX + i: i runs along the flag from the pole (0) to the fly
 * end, j runs down from the top. Column 0 is pinned to the pole. Forces: gravity, an aerodynamic wind term per
 * particle (normal * dot(normal, wind): the cloth catches the wind where it faces it, which makes it flap), a
 * little drag along the wind, gusts and turbulence. Constraints: structural + shear (stretch) and skip-one bend.
 * Fixed 30 Hz step; `sample(alpha)` writes the interpolated state (positions + normals) for rendering.
 * Positions are world metres relative to the pole top; zero allocations per step.
 *
 * Written for this project (the three.js cloth example, MIT, is the classic reference for the wind-on-normal term).
 */
export const NX = 16;
export const NY = 10;
export const NP = NX * NY;
export const STEP = 1 / 30;

type Pair = { a: Int16Array; b: Int16Array; rest: Float32Array; k: number };

function buildPairs(dx: number, dy: number): Pair[] {
  const s: [number, number, number][] = [];
  const b: [number, number, number][] = [];
  const id = (i: number, j: number) => j * NX + i;
  const diag = Math.hypot(dx, dy);
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      if (i + 1 < NX) s.push([id(i, j), id(i + 1, j), dx]);
      if (j + 1 < NY) s.push([id(i, j), id(i, j + 1), dy]);
      if (i + 1 < NX && j + 1 < NY) {
        s.push([id(i, j), id(i + 1, j + 1), diag]);
        s.push([id(i + 1, j), id(i, j + 1), diag]);
      }
      if (i + 2 < NX) b.push([id(i, j), id(i + 2, j), dx * 2]);
      if (j + 2 < NY) b.push([id(i, j), id(i, j + 2), dy * 2]);
    }
  const pack = (l: [number, number, number][], k: number): Pair => ({
    a: Int16Array.from(l, (p) => p[0]),
    b: Int16Array.from(l, (p) => p[1]),
    rest: Float32Array.from(l, (p) => p[2]),
    k,
  });
  return [pack(s, 1), pack(b, 0.35)];
}

export class Cloth {
  /** flag length (along the wind) and height, metres */
  L = 1;
  H = 1;
  readonly pos = new Float32Array(NP * 3);
  readonly prev = new Float32Array(NP * 3);
  /** state at the start of the current step (render interpolation) */
  readonly last = new Float32Array(NP * 3);
  readonly nrm = new Float32Array(NP * 3);
  private pairs: Pair[] = [];
  private acc = 0;
  private t = 0;
  seed = 0;
  /** wind: unit direction (x, z) and speed-ish strength */
  windX = 1;
  windZ = 0;
  strength = 1;

  constructor(L: number, H: number, seed = 0) {
    this.seed = seed;
    this.resize(L, H);
  }

  resize(L: number, H: number) {
    this.L = L;
    this.H = H;
    this.pairs = buildPairs(L / (NX - 1), H / (NY - 1));
    this.reset();
  }

  /** lay the cloth out straight downwind (a calm start that settles in a second) */
  reset() {
    const dx = this.L / (NX - 1), dy = this.H / (NY - 1);
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const k = (j * NX + i) * 3;
        const x = i * dx * 0.92;
        this.pos[k] = this.windX * x;
        this.pos[k + 1] = -j * dy - i * dx * 0.12;
        this.pos[k + 2] = this.windZ * x;
      }
    this.prev.set(this.pos);
    this.last.set(this.pos);
    this.acc = 0;
  }

  setWind(x: number, z: number, strength: number) {
    const l = Math.hypot(x, z) || 1;
    this.windX = x / l;
    this.windZ = z / l;
    this.strength = strength;
  }

  /** advance by dt (s), fixed 30 Hz steps; returns the interpolation alpha for sample() */
  advance(dt: number): number {
    this.acc += Math.min(dt, 0.1);
    let n = 0;
    while (this.acc >= STEP && n < 3) {
      this.last.set(this.pos);
      this.step(STEP);
      this.acc -= STEP;
      n++;
    }
    if (n === 3) this.acc = 0; // fell behind: drop the backlog, never spiral
    return this.acc / STEP;
  }

  private step(h: number) {
    this.t += h;
    const t = this.t, sd = this.seed * 17.3;
    const p = this.pos, q = this.prev;
    // gusts: slow swell + quicker flutter, never fully calm
    const gust = 0.72 + 0.22 * Math.sin(t * 0.63 + sd) + 0.12 * Math.sin(t * 1.71 + sd * 1.7) + 0.06 * Math.sin(t * 4.3 + sd * 0.3);
    const ws = 17 * this.strength * gust;
    const wx = this.windX * ws, wz = this.windZ * ws;
    // perpendicular (horizontal) for turbulence
    const px = -this.windZ, pz = this.windX;
    const g = -7.5; // a touch light: a stylised flag that flies, never a wet rag
    const damp = 0.985;
    const h2 = h * h;
    this.computeNormals(p);
    const nrm = this.nrm;
    for (let j = 0; j < NY; j++)
      for (let i = 1; i < NX; i++) {
        const k = (j * NX + i) * 3;
        const u = i / (NX - 1);
        const turb = Math.sin(t * 2.9 + i * 0.55 + j * 0.31 + sd) * 0.6 + Math.sin(t * 5.7 - i * 0.9 + sd * 2.1) * 0.4;
        const vwx = wx + px * turb * 3.2 * (0.4 + u);
        const vwy = Math.sin(t * 2.3 + i * 0.4 + sd) * 1.2;
        const vwz = wz + pz * turb * 3.2 * (0.4 + u);
        const nx = nrm[k], ny = nrm[k + 1], nz = nrm[k + 2];
        const d = nx * vwx + ny * vwy + nz * vwz;
        // aerodynamic push along the normal + a little drag along the wind
        const ax = nx * d * 0.7 + vwx * 0.62;
        const ay = ny * d * 0.7 + vwy * 0.62 + g;
        const az = nz * d * 0.7 + vwz * 0.62;
        const x = p[k], y = p[k + 1], z = p[k + 2];
        p[k] = x + (x - q[k]) * damp + ax * h2;
        p[k + 1] = y + (y - q[k + 1]) * damp + ay * h2;
        p[k + 2] = z + (z - q[k + 2]) * damp + az * h2;
        q[k] = x;
        q[k + 1] = y;
        q[k + 2] = z;
      }
    for (let it = 0; it < 4; it++) {
      for (const pr of this.pairs) this.relax(pr);
      this.pin();
    }
  }

  private pin() {
    const dy = this.H / (NY - 1);
    for (let j = 0; j < NY; j++) {
      const k = j * NX * 3;
      this.pos[k] = 0;
      this.pos[k + 1] = -j * dy;
      this.pos[k + 2] = 0;
      this.prev[k] = 0;
      this.prev[k + 1] = -j * dy;
      this.prev[k + 2] = 0;
    }
  }

  private relax(pr: Pair) {
    const p = this.pos;
    const { a, b, rest, k } = pr;
    for (let c = 0; c < a.length; c++) {
      const ia = a[c] * 3, ib = b[c] * 3;
      const dx = p[ib] - p[ia], dy = p[ib + 1] - p[ia + 1], dz = p[ib + 2] - p[ia + 2];
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      const diff = ((len - rest[c]) / len) * 0.5 * k;
      // pinned column (i = 0) does not move
      const wa = a[c] % NX === 0 ? 0 : 1, wb = b[c] % NX === 0 ? 0 : 1;
      const s = wa + wb;
      if (!s) continue;
      const fa = (diff * 2 * wa) / s, fb = (diff * 2 * wb) / s;
      p[ia] += dx * fa;
      p[ia + 1] += dy * fa;
      p[ia + 2] += dz * fa;
      p[ib] -= dx * fb;
      p[ib + 1] -= dy * fb;
      p[ib + 2] -= dz * fb;
    }
  }

  /** normals from grid neighbours: cross(along-flag tangent, upward tangent) = the plane's front side */
  computeNormals(src: Float32Array, out: Float32Array = this.nrm) {
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const k = (j * NX + i) * 3;
        const i0 = (j * NX + Math.max(0, i - 1)) * 3, i1 = (j * NX + Math.min(NX - 1, i + 1)) * 3;
        const j0 = (Math.max(0, j - 1) * NX + i) * 3, j1 = (Math.min(NY - 1, j + 1) * NX + i) * 3;
        const ux = src[i1] - src[i0], uy = src[i1 + 1] - src[i0 + 1], uz = src[i1 + 2] - src[i0 + 2];
        // upward: row above minus row below
        const vx = src[j0] - src[j1], vy = src[j0 + 1] - src[j1 + 1], vz = src[j0 + 2] - src[j1 + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        nx /= l; ny /= l; nz /= l;
        out[k] = nx;
        out[k + 1] = ny;
        out[k + 2] = nz;
      }
  }

  /** interpolated positions (last -> pos) into outPos (stride 4) and normals into outNrm (stride 4) */
  private readonly sP = new Float32Array(NP * 3);
  private readonly sN = new Float32Array(NP * 3);
  sample(alpha: number, outPos: Float32Array, outNrm: Float32Array, off: number) {
    const a = this.last, b = this.pos, sp = this.sP, sn = this.sN;
    for (let k = 0; k < NP * 3; k++) sp[k] = a[k] + (b[k] - a[k]) * alpha;
    this.computeNormals(sp, sn);
    for (let k = 0; k < NP; k++) {
      const o = off + k * 4, s = k * 3;
      outPos[o] = sp[s];
      outPos[o + 1] = sp[s + 1];
      outPos[o + 2] = sp[s + 2];
      outPos[o + 3] = 1;
      outNrm[o] = sn[s];
      outNrm[o + 1] = sn[s + 1];
      outNrm[o + 2] = sn[s + 2];
      outNrm[o + 3] = 1;
    }
  }
}

/**
 * R-1 — the navmesh is the zone grid: a walkable bitmap (0.5 m cells) with furniture footprints blocked, A* with
 * 8 neighbours (no corner cutting, octile heuristic, binary heap), then line-of-sight string pulling.
 * No three.js; allocation only when a path is planned (a click), never per frame.
 */
export class NavGrid {
  readonly cs: number;
  readonly nx: number;
  readonly nz: number;
  readonly x0: number;
  readonly z0: number;
  readonly walk: Uint8Array;
  private g: Float32Array;
  private from: Int32Array;
  private seen: Uint32Array;
  private stamp = 0;

  constructor(x0: number, z0: number, x1: number, z1: number, cs = 0.5) {
    this.cs = cs;
    this.x0 = x0;
    this.z0 = z0;
    this.nx = Math.max(1, Math.round((x1 - x0) / cs));
    this.nz = Math.max(1, Math.round((z1 - z0) / cs));
    const n = this.nx * this.nz;
    this.walk = new Uint8Array(n).fill(1);
    this.g = new Float32Array(n);
    this.from = new Int32Array(n);
    this.seen = new Uint32Array(n);
  }

  cx(x: number) {
    return Math.min(this.nx - 1, Math.max(0, Math.floor((x - this.x0) / this.cs)));
  }
  cz(z: number) {
    return Math.min(this.nz - 1, Math.max(0, Math.floor((z - this.z0) / this.cs)));
  }
  /** block a rectangle (metres), grown by `pad` */
  block(x0: number, z0: number, x1: number, z1: number, pad = 0.3) {
    const a = this.cx(Math.min(x0, x1) - pad);
    const b = this.cx(Math.max(x0, x1) + pad - 1e-6);
    const c = this.cz(Math.min(z0, z1) - pad);
    const d = this.cz(Math.max(z0, z1) + pad - 1e-6);
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) this.walk[j * this.nx + i] = 0;
  }
  /** unblock (doorways, approach points) */
  open(x0: number, z0: number, x1: number, z1: number) {
    for (let j = this.cz(Math.min(z0, z1)); j <= this.cz(Math.max(z0, z1)); j++) for (let i = this.cx(Math.min(x0, x1)); i <= this.cx(Math.max(x0, x1)); i++) this.walk[j * this.nx + i] = 1;
  }
  ok(x: number, z: number): boolean {
    const i = Math.floor((x - this.x0) / this.cs);
    const j = Math.floor((z - this.z0) / this.cs);
    if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return false;
    return this.walk[j * this.nx + i] === 1;
  }
  /** nearest walkable cell centre to (x, z) (spiral search), written into out */
  nearest(x: number, z: number, out: { x: number; z: number }): boolean {
    const ci = this.cx(x);
    const cj = this.cz(z);
    for (let r = 0; r < Math.max(this.nx, this.nz); r++) {
      let best = -1;
      let bd = Infinity;
      for (let j = cj - r; j <= cj + r; j++)
        for (let i = ci - r; i <= ci + r; i++) {
          if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) continue;
          if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r) continue;
          const k = j * this.nx + i;
          if (!this.walk[k]) continue;
          const dx = this.x0 + (i + 0.5) * this.cs - x;
          const dz = this.z0 + (j + 0.5) * this.cs - z;
          const d = dx * dx + dz * dz;
          if (d < bd) {
            bd = d;
            best = k;
          }
        }
      if (best >= 0) {
        out.x = this.x0 + ((best % this.nx) + 0.5) * this.cs;
        out.z = this.z0 + (Math.floor(best / this.nx) + 0.5) * this.cs;
        return true;
      }
    }
    return false;
  }
  /** straight walkable segment? (samples every cs / 2) */
  los(ax: number, az: number, bx: number, bz: number): boolean {
    const d = Math.hypot(bx - ax, bz - az);
    const n = Math.ceil(d / (this.cs * 0.5));
    for (let s = 1; s <= n; s++) {
      const t = s / n;
      if (!this.ok(ax + (bx - ax) * t, az + (bz - az) * t)) return false;
    }
    return true;
  }

  /** A* from a to b (metres). Returns waypoints [x, z, x, z, …] after string pulling (excluding the start), or null */
  path(ax: number, az: number, bx: number, bz: number): number[] | null {
    const tgt = { x: bx, z: bz };
    if (!this.ok(bx, bz) && !this.nearest(bx, bz, tgt)) return null;
    if (this.los(ax, az, tgt.x, tgt.z)) return [tgt.x, tgt.z];
    const start = { x: ax, z: az };
    if (!this.ok(ax, az)) this.nearest(ax, az, start);
    const nx = this.nx;
    const s = this.cz(start.z) * nx + this.cx(start.x);
    const e = this.cz(tgt.z) * nx + this.cx(tgt.x);
    if (++this.stamp === 0xffffffff) {
      this.seen.fill(0);
      this.stamp = 1;
    }
    const st = this.stamp;
    const heap: number[] = [];
    const f: number[] = [];
    const push = (k: number, fk: number) => {
      heap.push(k);
      f.push(fk);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (f[p] <= f[i]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        [f[p], f[i]] = [f[i], f[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const lk = heap.pop()!;
      const lf = f.pop()!;
      if (heap.length) {
        heap[0] = lk;
        f[0] = lf;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1;
          const r = l + 1;
          let m = i;
          if (l < heap.length && f[l] < f[m]) m = l;
          if (r < heap.length && f[r] < f[m]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          [f[m], f[i]] = [f[i], f[m]];
          i = m;
        }
      }
      return top;
    };
    const ex = e % nx;
    const ez = Math.floor(e / nx);
    const h = (k: number) => {
      const dx = Math.abs((k % nx) - ex);
      const dz = Math.abs(Math.floor(k / nx) - ez);
      return Math.max(dx, dz) + 0.41421356 * Math.min(dx, dz);
    };
    const closedSet = new Uint8Array(this.walk.length);
    this.seen[s] = st;
    this.g[s] = 0;
    this.from[s] = -1;
    push(s, h(s));
    let found = false;
    let guard = 0;
    while (heap.length && guard++ < 40000) {
      const k = pop();
      if (closedSet[k]) continue;
      closedSet[k] = 1;
      if (k === e) {
        found = true;
        break;
      }
      const i = k % nx;
      const j = Math.floor(k / nx);
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const ii = i + di;
          const jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= nx || jj >= this.nz) continue;
          const kk = jj * nx + ii;
          if (!this.walk[kk] || closedSet[kk]) continue;
          // no corner cutting
          if (di && dj && (!this.walk[j * nx + ii] || !this.walk[jj * nx + i])) continue;
          const ng = this.g[k] + (di && dj ? 1.41421356 : 1);
          if (this.seen[kk] !== st || ng < this.g[kk]) {
            this.seen[kk] = st;
            this.g[kk] = ng;
            this.from[kk] = k;
            push(kk, ng + h(kk));
          }
        }
    }
    if (!found) return null;
    // cells back to the start
    const cells: number[] = [];
    for (let k = e; k !== -1 && k !== s; k = this.from[k]) cells.push(k);
    cells.reverse();
    const pts: number[] = [];
    for (const k of cells) pts.push(this.x0 + ((k % nx) + 0.5) * this.cs, this.z0 + (Math.floor(k / nx) + 0.5) * this.cs);
    pts[pts.length - 2] = tgt.x;
    pts[pts.length - 1] = tgt.z;
    // string pulling: from the current anchor, jump to the farthest visible waypoint
    const out: number[] = [];
    let axp = ax;
    let azp = az;
    let i = 0;
    const n = pts.length / 2;
    while (i < n) {
      let far = i;
      for (let k = n - 1; k > i; k--)
        if (this.los(axp, azp, pts[k * 2], pts[k * 2 + 1])) {
          far = k;
          break;
        }
      out.push(pts[far * 2], pts[far * 2 + 1]);
      axp = pts[far * 2];
      azp = pts[far * 2 + 1];
      i = far + 1;
    }
    return out;
  }
}

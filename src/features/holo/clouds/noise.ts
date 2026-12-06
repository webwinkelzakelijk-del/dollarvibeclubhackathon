/**
 * C-8 — tileable cloud noise, baked once on the CPU (no shader noise per step: one texture fetch = one octave stack).
 * Own implementation of periodic value-noise fbm (lattice indices wrap, so the texture tiles seamlessly).
 *   R: coverage A (large shapes)      G: coverage B (other seed; drifts at another speed -> the shapes slowly morph)
 *   B: detail (erodes the edges)      A: 255
 * Each channel is stretched to the full 0..255 range.
 */

function lattice(period: number, seed: number): Float32Array {
  const g = new Float32Array(period * period);
  let s = (seed * 2654435761) >>> 0 || 1;
  for (let i = 0; i < g.length; i++) {
    // xorshift32
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    g[i] = s / 4294967296;
  }
  return g;
}

/** periodic fbm sampled on an N x N grid: base lattice period `p0`, `oct` octaves (period doubles, amplitude halves) */
function fbm(N: number, p0: number, oct: number, seed: number, out: Float32Array) {
  out.fill(0);
  let amp = 1;
  let period = p0;
  for (let o = 0; o < oct; o++) {
    const L = lattice(period, seed * 31 + o * 7 + 1);
    const k = period / N;
    for (let y = 0; y < N; y++) {
      const fy = y * k;
      const iy = Math.floor(fy);
      let ty = fy - iy;
      ty = ty * ty * (3 - 2 * ty);
      const y0 = (iy % period) * period;
      const y1 = ((iy + 1) % period) * period;
      for (let x = 0; x < N; x++) {
        const fx = x * k;
        const ix = Math.floor(fx);
        let tx = fx - ix;
        tx = tx * tx * (3 - 2 * tx);
        const x0 = ix % period;
        const x1 = (ix + 1) % period;
        const a = L[y0 + x0] + (L[y0 + x1] - L[y0 + x0]) * tx;
        const b = L[y1 + x0] + (L[y1 + x1] - L[y1 + x0]) * tx;
        out[y * N + x] += (a + (b - a) * ty) * amp;
      }
    }
    amp *= 0.5;
    period *= 2;
    if (period > N) break;
  }
}

function stretch(src: Float32Array, dst: Uint8Array, ch: number, gamma = 1) {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < src.length; i++) {
    lo = Math.min(lo, src[i]);
    hi = Math.max(hi, src[i]);
  }
  const k = 1 / Math.max(1e-6, hi - lo);
  for (let i = 0; i < src.length; i++) dst[i * 4 + ch] = Math.round(Math.pow((src[i] - lo) * k, gamma) * 255);
}

export function bakeCloudNoise(N = 256): Uint8Array {
  const px = new Uint8Array(N * N * 4);
  const tmp = new Float32Array(N * N);
  fbm(N, 4, 5, 11, tmp);
  stretch(tmp, px, 0);
  fbm(N, 4, 5, 29, tmp);
  stretch(tmp, px, 1);
  fbm(N, 16, 3, 47, tmp);
  stretch(tmp, px, 2);
  for (let i = 0; i < N * N; i++) px[i * 4 + 3] = 255;
  return px;
}

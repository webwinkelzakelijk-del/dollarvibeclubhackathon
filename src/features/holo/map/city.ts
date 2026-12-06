/**
 * C-2 — THE FILLER CITY: thousands of ordinary buildings on every non-brand plot of the core grid and along every
 * road outside it. ONE instanced draw call (InstancedBufferGeometry + ShaderMaterial); per instance only 8 floats
 * (x, z, rotation, height, width, depth, seed, hidden). Translucent Shadows glass with a fine facade grid, a few
 * quiet lit windows, Outline-tinted top edges, distance fade into the dark. Deterministic for the district seed.
 *
 * LOD = instanceCount: instances are sorted centre-first (with jitter), so a tier simply draws a prefix.
 * Plots of brand rooms (and the ring of open plots around them) are hidden on the GPU via the `hidden` float,
 * rewritten only when the room list changes (setRooms), never per frame.
 */
import * as THREE from "three";
import { CELL, MAP_HALF, mulberry32, fbm, type District, type Road } from "./district";
import { HOLO_COMMON } from "./shaders";
import { CITY_HEX } from "./palette";
import { SEASON_GLSL, seasonUniforms } from "../season/uniforms";

/** buildings drawn per device tier (prefix of the centre-first list) */
export const CITY_COUNT = [3200, 5200, 9000, 12500, 16000] as const;
const MAX_BUILDINGS = 16000;

/** filler height caps (m): brand blocks start at ~25 m, so ordinary buildings always stay below them */
const H_MAX = 21;

export type CityData = {
  /** x, z, rot, h per building */
  a: Float32Array;
  /** w, d, seed, hidden per building */
  b: Float32Array;
  /** core cell key (cellKey) or -1 for road-side buildings */
  cell: Int32Array;
  count: number;
};

const cellKey = (gx: number, gy: number) => (gx + 2048) * 4096 + (gy + 2048);
const RES = 2.5; // occupancy raster resolution (m)
const CLEAR = [9.5, 6.5, 4.8, 8]; // road centre -> building face clearance per class (m)

export function generateCity(d: District, seed = 11): CityData {
  const rnd = mulberry32(seed);
  const N = Math.ceil((2 * MAP_HALF) / RES);
  const occ = new Uint8Array(N * N);
  const toG = (v: number) => Math.floor((v + MAP_HALF) / RES);
  const mark = (x: number, z: number, r: number) => {
    const gx0 = toG(x - r);
    const gx1 = toG(x + r);
    const gz0 = toG(z - r);
    const gz1 = toG(z + r);
    for (let gz = Math.max(0, gz0); gz <= Math.min(N - 1, gz1); gz++)
      for (let gx = Math.max(0, gx0); gx <= Math.min(N - 1, gx1); gx++) occ[gz * N + gx] = 1;
  };
  const isOcc = (x: number, z: number) => {
    const gx = toG(x);
    const gz = toG(z);
    if (gx < 0 || gz < 0 || gx >= N || gz >= N) return true;
    return occ[gz * N + gx] === 1;
  };
  // roads into the raster (clearance discs every ~2 m)
  const rasterRoad = (r: Road) => {
    const p = r.pts;
    const rad = CLEAR[r.cls] - 3;
    for (let i = 0; i < p.length - 2; i += 2) {
      const ax = p[i];
      const az = p[i + 1];
      const bx = p[i + 2];
      const bz = p[i + 3];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2.5));
      for (let k = 0; k <= n; k++) mark(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, rad);
    }
  };
  for (const r of d.roads) rasterRoad(r);

  const out: { x: number; z: number; rot: number; h: number; w: number; dd: number; seed: number; cell: number; pri: number }[] = [];
  const sstep = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  /** footprint test + mark (rotated rect sampled every ~3 m) */
  const fits = (x: number, z: number, c: number, s: number, w: number, dd: number, doMark: boolean) => {
    const nu = Math.max(1, Math.ceil(w / 3));
    const nv = Math.max(1, Math.ceil(dd / 3));
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        const u = (i / nu - 0.5) * (w - 1);
        const v = (j / nv - 0.5) * (dd - 1);
        const px = x + u * c - v * s;
        const pz = z + u * s + v * c;
        if (doMark) mark(px, pz, 1.2);
        else if (isOcc(px, pz)) return false;
      }
    return true;
  };

  // ---------- core: every grid plot (40 m) gets 1, 2 or 4 buildings ----------
  const K = Math.ceil(620 / CELL);
  for (let gy = -K; gy <= K + 1; gy++)
    for (let gx = -K; gx <= K + 1; gx++) {
      const cx = (gx - 0.5) * CELL;
      const cz = (gy - 0.5) * CELL;
      if (!d.inCore(cx, cz) || d.isWater(cx, cz)) continue;
      if (gx >= 0 && gx <= 1 && gy >= 0 && gy <= 1) continue; // Tribe Center plaza
      const r = Math.hypot(cx, cz);
      const key = cellKey(gx, gy);
      const pick = rnd();
      const inner = CELL - 11; // setback from the cell-boundary streets
      const lots: [number, number, number, number][] = [];
      if (pick < 0.3) lots.push([0, 0, inner * (0.82 + rnd() * 0.18), inner * (0.82 + rnd() * 0.18)]);
      else if (pick < 0.62) {
        const half = (inner - 3) / 2;
        const vert = rnd() < 0.5;
        for (const sgn of [-1, 1]) lots.push(vert ? [sgn * (half / 2 + 1.5), 0, half, inner * (0.75 + rnd() * 0.25)] : [0, sgn * (half / 2 + 1.5), inner * (0.75 + rnd() * 0.25), half]);
      } else {
        const q = (inner - 3) / 2;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) if (rnd() < 0.9) lots.push([sx * (q / 2 + 1.5), sz * (q / 2 + 1.5), q * (0.8 + rnd() * 0.2), q * (0.8 + rnd() * 0.2)]);
      }
      const cap = Math.min(H_MAX, 9 + r * 0.055);
      for (const [ox, oz, w, dd] of lots) {
        const x = cx + ox;
        const z = cz + oz;
        const base = 6 + 15 * sstep(620, 80, r);
        const h = Math.min(cap, Math.max(4, base * (0.5 + rnd() * 0.65)));
        out.push({ x, z, rot: 0, h, w, dd, seed: rnd(), cell: key, pri: r * 0.6 });
        fits(x, z, 1, 0, w, dd, true);
      }
    }

  // ---------- outside the core: buildings line both sides of every street ----------
  const order = d.roads.map((r, i) => i).sort((a, b) => d.roads[a].cls - d.roads[b].cls);
  for (const ri of order) {
    const road = d.roads[ri];
    if (road.cls === 3) continue;
    const p = road.pts;
    const m = p.length / 2;
    // walk the polyline at a random frontage step
    let seg = 0;
    let segPos = 0;
    let carry = 0;
    while (seg < m - 1) {
      const ax = p[seg * 2];
      const az = p[seg * 2 + 1];
      const bx = p[seg * 2 + 2];
      const bz = p[seg * 2 + 3];
      const L = Math.hypot(bx - ax, bz - az) || 1e-3;
      if (segPos > L) {
        segPos -= L;
        seg++;
        continue;
      }
      const tx = (bx - ax) / L;
      const tz = (bz - az) / L;
      const x0 = ax + tx * segPos;
      const z0 = az + tz * segPos;
      const step = road.cls === 0 ? 16 + rnd() * 12 : 11 + rnd() * 10;
      segPos += step;
      carry++;
      if (d.inCore(x0, z0)) continue;
      const r = Math.hypot(x0, z0);
      const dens = fbm(x0 * 0.0016 + 3, z0 * 0.0016 + 7, 3, 21);
      // sparse outskirts: skip some frontage far from the centre / in low-density noise
      if (rnd() > 0.35 + 0.65 * sstep(2500, 700, r) * (0.5 + dens)) continue;
      const rot = Math.atan2(tz, tx);
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      for (const side of [-1, 1]) {
        let w = step * (0.6 + rnd() * 0.25);
        let dd = road.cls === 0 ? 12 + rnd() * 14 : 8 + rnd() * 12;
        for (let attempt = 0; attempt < 2; attempt++) {
          const off = CLEAR[road.cls] + dd / 2 + 1;
          const x = x0 - tz * off * side;
          const z = z0 + tx * off * side;
          if (Math.abs(x) > MAP_HALF - 30 || Math.abs(z) > MAP_HALF - 30) break;
          if (fits(x, z, c, s, w, dd, false) && !d.isWater(x, z)) {
            fits(x, z, c, s, w, dd, true);
            const cen = sstep(2600, 300, r);
            let h = 3.5 + (3 + 13 * cen) * (0.35 + dens * 0.9) * (0.6 + rnd() * 0.6);
            if (road.cls === 0) h *= 1.25;
            h = Math.min(H_MAX - 2, Math.max(3, h));
            out.push({ x, z, rot, h, w, dd, seed: rnd(), cell: -1, pri: r + rnd() * 420 });
            break;
          }
          w *= 0.7;
          dd *= 0.6;
        }
      }
    }
    void carry;
  }

  out.sort((a, b) => a.pri - b.pri);
  const count = Math.min(MAX_BUILDINGS, out.length);
  const a = new Float32Array(count * 4);
  const b = new Float32Array(count * 4);
  const cell = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    const o = out[i];
    a[i * 4] = o.x;
    a[i * 4 + 1] = o.z;
    a[i * 4 + 2] = o.rot;
    a[i * 4 + 3] = o.h;
    b[i * 4] = o.w;
    b[i * 4 + 1] = o.dd;
    b[i * 4 + 2] = o.seed;
    b[i * 4 + 3] = 0;
    cell[i] = o.cell;
  }
  return { a, b, cell, count };
}

const CITY_VERT = /* glsl */ `
${HOLO_COMMON}
attribute vec4 aA; // x z rot h
attribute vec4 aB; // w d seed hidden
varying vec3 vLocal;
varying vec3 vSize;
varying vec3 vN;
varying vec3 vWorld;
varying float vSeed;
varying float vProg;
varying float vGrow;
varying vec2 vDn; // D-1: x night (whole building flips), y metres since the terminator passed it
void main() {
  float prog = holoTileProgress(aA.xy);
  // entry reveal: a wave from the Tribe Center outwards, every building rising from the ground (small jitter)
  float rr = clamp(length(aA.xy) / (uWorldR * 1.3), 0.0, 1.0);
  float delay = 0.16 + 0.6 * rr + holoHash(aA.xy * 0.37) * 0.05;
  float wave = clamp((uReveal - delay) / 0.14, 0.0, 1.0);
  float grow = holoRise(wave);
  vGrow = wave;
  float keep = step(0.002, 1.0 - aB.w); // hidden: no footprint at all (a flat box flickered against the ground)
  vec3 size = vec3(aB.x * keep, max(0.01, aA.w * grow) * (1.0 - aB.w), aB.y * keep);
  vec3 p = position * size;
  float c = cos(aA.z);
  float s = sin(aA.z);
  vec3 w = vec3(aA.x + p.x * c - p.z * s, p.y, aA.y + p.x * s + p.z * c);
  w.y -= (1.0 - holoRise(prog)) * uDrop;
  // C-2 hover: buildings near the cursor lift a few metres (whole building, roof edges included)
  w.y += holoCursor(aA.xy) * 4.0;
  vN = vec3(normal.x * c - normal.z * s, normal.y, normal.x * s + normal.z * c);
  vLocal = p;
  vSize = size;
  vWorld = w;
  vSeed = aB.z;
  vProg = prog;
  float since = dnSinceB(aA.xy, aB.z);
  vDn = vec2(uDayLight.x > 0.001 ? step(0.0, since) : 1.0, since);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

const CITY_FRAG = /* glsl */ `
${HOLO_COMMON}
${SEASON_GLSL}
uniform vec3 uShadow;
uniform vec3 uOutline;
uniform vec3 uActive;
uniform vec3 uSign;
uniform float uDetail;
uniform float uGain;
varying vec3 vLocal;
varying vec3 vSize;
varying vec3 vN;
varying vec3 vWorld;
varying float vSeed;
varying float vProg;
varying float vGrow;
varying vec2 vDn;
void main() {
  vec3 n = normalize(vN);
  float isTop = step(0.5, n.y);
  float h = vSize.y;
  float y = vLocal.y;
  // vertical box edges (side faces): distance to the nearest vertical edge
  vec3 dd = vec3(vSize.x * 0.5 - abs(vLocal.x), min(y, h - y), vSize.z * 0.5 - abs(vLocal.z));
  float side = abs(n.x) > 0.5 ? dd.z : dd.x;
  float aaS = fwidth(side) * 1.3 + 1e-4;
  float vEdge = (1.0 - isTop) * (1.0 - smoothstep(0.0, aaS, side - 0.08));
  // top rim: on the roof the distance to its border, on the facades the distance to the roof line
  float rimD = isTop > 0.5 ? min(dd.x, dd.z) : (h - y);
  float aaR = fwidth(rimD) * 1.4 + 1e-4;
  float rim = 1.0 - smoothstep(0.0, aaR, rimD - 0.06);
  // facade grid: mullions every 2.6 m, floors every 3.2 m; vanishes when it would alias
  float u = abs(n.x) > 0.5 ? vLocal.z : vLocal.x;
  vec2 g = vec2(u / 2.6 + vSeed * 7.0, y / 3.2);
  vec2 fw = fwidth(g);
  vec2 gl = abs(fract(g) - 0.5) / max(fw, vec2(1e-4));
  float line = (1.0 - min(min(gl.x, gl.y) * 0.9, 1.0)) * (1.0 - isTop);
  float gridFade = 1.0 - smoothstep(0.22, 0.55, max(fw.x, fw.y));
  line *= gridFade * uDetail;
  // a few quiet lit windows (mostly teal, rare cream)
  vec2 cid = floor(g);
  float hsh = holoHash(cid + vec2(vSeed * 113.0, vSeed * 71.0));
  float win = step(0.955, hsh) * (1.0 - isTop) * step(0.8, y) * gridFade;
  // C-10: windows switch on at dusk, staggered (whole buildings tend to go together, then window by window)
  // D-1: behind the terminator the windows switch on with a stagger (whole buildings first, then window by window)
  float wDelay = mix(holoHash(cid * 1.37 + vec2(vSeed * 31.0, 5.0)), vSeed, 0.55);
  win *= step(wDelay, clamp((vDn.y - 6.0) / 220.0, 0.0, 1.0) * 1.02 - 0.01);
  vec2 wf = abs(fract(g) - 0.5);
  win *= step(wf.x, 0.33) * step(wf.y, 0.28);
  vec3 winCol = mix(uActive, uOutline, step(0.992, hsh));
  // glass body: dark Shadows, lighter with height and at grazing angles
  vec3 v = normalize(cameraPosition - vWorld);
  float fres = pow(1.0 - abs(dot(n, v)), 2.0);
  float g01 = clamp(y / max(h, 0.01), 0.0, 1.0);
  vec3 col = uShadow * (0.12 + 0.1 * g01 + isTop * (0.03 + 0.05 * uDetail) + fres * 0.16);
  col += uShadow * line * 0.32;
  col += uShadow * vEdge * 0.35;
  col += winCol * win * 0.38 * uGain;
  col += uOutline * rim * (0.05 + 0.11 * uDetail) * uGain;
  // rising buildings: a teal crest on the roof line while they grow
  float crest = vGrow * (1.0 - vGrow) * 4.0;
  col += uActive * crest * (rim * 0.9 + 0.12);
  // D-1 day: a white-cream scale model: lit / shade faces, soft AO toward the base, the sun's shadow, fine ink
  // lines on every box edge (fading out before they would grey the far city), the facade grid barely engraved
  float nt = vDn.x;
  float flip = 0.0;
  if (nt < 0.5) {
    float sh = dnShadow(vWorld, n);
    vec3 alb = uDayBody * (0.96 + 0.06 * vSeed) * (1.0 + isTop * 0.03);
    vec3 dayc = dnLit(alb, n, sh) * mix(0.8 + 0.2 * smoothstep(0.0, 7.0, y), 1.0, isTop);
    float baseD = y;
    float aaB = fwidth(baseD) * 1.3 + 1e-4;
    float baseL = (1.0 - isTop) * (1.0 - smoothstep(0.0, aaB, baseD - 0.05));
    float inkFade = 1.0 - smoothstep(1.2, 3.2, aaS / 1.3);
    float ink = max(max(vEdge, rim), baseL) * 0.82 * inkFade + line * 0.09;
    dayc = mix(dayc, DN_INK, ink);
    dayc += uActive * crest * (rim * 0.9 + 0.12);
    col = dayc;
  }
  // the flip: a teal flash on the edges + roof line as the terminator passes (both directions)
  flip = dnFlash(vDn.y) * step(abs(vDn.y), 1e5);
  col += uActive * flip * (max(vEdge, rim) * 0.9 + 0.08) * uGain;
  float a = holoAtmos(vWorld) * smoothstep(0.0, 0.25, vGrow) * smoothstep(0.2, 0.7, vProg);
  col = mix(uFogColor, col, a);
  float alpha = (0.8 + fres * 0.12 + rim * 0.1) * mix(0.4, 1.0, a);
  alpha = mix(mix(0.4, 1.0, a), alpha, vDn.x); // D-1: solid by day (a model, not glass)
  gl_FragColor = vec4(col, alpha);
  gl_FragColor = seasonSnowCap(gl_FragColor, isTop * step(0.98, vGrow), rim * step(0.98, vGrow), vWorld, a, uFogColor); // F-2 snow on the roofs
}
`;

export type CityMesh = {
  mesh: THREE.Mesh;
  data: CityData;
  setTier: (t: number) => void;
  /** hide fillers on brand plots + the open ring around them */
  setRooms: (rooms: { x: number; y: number }[]) => void;
  /** close-zoom detail (facade grid) 0..1 */
  setDetail: (d: number) => void;
  dispose: () => void;
};

export function createCity(d: District, shared: Record<string, THREE.IUniform>, tier: number): CityMesh {
  const data = generateCity(d);
  const box = new THREE.BoxGeometry(1, 1, 1);
  box.translate(0, 0.5, 0);
  box.deleteAttribute("uv");
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = box.index;
  geo.setAttribute("position", box.getAttribute("position"));
  geo.setAttribute("normal", box.getAttribute("normal"));
  const aA = new THREE.InstancedBufferAttribute(data.a, 4);
  const origH = new Float32Array(data.count);
  for (let i = 0; i < data.count; i++) origH[i] = data.a[i * 4 + 3];
  const aB = new THREE.InstancedBufferAttribute(data.b, 4);
  geo.setAttribute("aA", aA);
  geo.setAttribute("aB", aB);
  geo.instanceCount = Math.min(data.count, CITY_COUNT[tier] ?? CITY_COUNT[2]);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      uShadow: { value: new THREE.Color(CITY_HEX.shadows) },
      uOutline: { value: new THREE.Color(CITY_HEX.outline) },
      uActive: { value: new THREE.Color(CITY_HEX.active) },
      uSign: { value: new THREE.Color(CITY_HEX.signs) },
      uDetail: { value: 1 },
      uGain: { value: 1 },
      ...seasonUniforms,
    },
    vertexShader: CITY_VERT,
    fragmentShader: CITY_FRAG.replace(/}\s*$/, "  #include <colorspace_fragment>\n}\n"),
    transparent: true,
    depthWrite: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "holo-city:fillers";
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.userData.collide = false;
  return {
    mesh,
    data,
    setTier: (t) => {
      geo.instanceCount = Math.min(data.count, CITY_COUNT[t] ?? CITY_COUNT[2]);
      mat.uniforms.uGain.value = t >= 2 ? 0.8 : 1;
    },
    setRooms: (rooms) => {
      // The brand cluster is the downtown core and must read (and click) from every angle: no filler on the plots
      // around a brand or the plaza, low fillers (<= 8 m) within 3 plots, <= 13 m within 5 plots.
      const pts: [number, number][] = rooms.map((r) => [r.x, r.y]);
      for (let gx = 0; gx <= 1; gx++) for (let gy = 0; gy <= 1; gy++) pts.push([gx, gy]);
      let hideCh = false;
      let hCh = false;
      for (let i = 0; i < data.count; i++) {
        if (data.cell[i] < 0) continue;
        const gx = Math.floor(data.cell[i] / 4096) - 2048;
        const gy = (data.cell[i] % 4096) - 2048;
        let dmin = 99;
        for (const [px, py] of pts) {
          const d = Math.max(Math.abs(px - gx), Math.abs(py - gy));
          if (d < dmin) dmin = d;
        }
        const v = dmin <= 1 ? 1 : 0;
        if (data.b[i * 4 + 3] !== v) {
          data.b[i * 4 + 3] = v;
          hideCh = true;
        }
        const h = Math.min(origH[i], dmin <= 3 ? 8 : dmin <= 5 ? 13 : H_MAX);
        if (data.a[i * 4 + 3] !== h) {
          data.a[i * 4 + 3] = h;
          hCh = true;
        }
      }
      if (hideCh) aB.needsUpdate = true;
      if (hCh) aA.needsUpdate = true;
    },
    setDetail: (x) => {
      mat.uniforms.uDetail.value = x;
    },
    dispose: () => {
      geo.dispose();
      box.dispose();
      mat.dispose();
    },
  };
}

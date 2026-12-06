/**
 * F-1 LIVING CITY — the 3D part (own layer "life"; lane F-1).
 *
 *  1. PRESENCE PULSE  buildings with people inside get a soft teal heartbeat on their edges (one InstancedMesh of
 *                     edge-only boxes; the beat runs on the map's shared time uniform, so it costs nothing on top
 *                     of the ambient frames and is a calm static glow on tiers without ambient frames).
 *  2. VISITOR TRAILS  a short comet of light runs along the real streets from the Tribe Center plaza to a building
 *                     when someone just walked in (one InstancedMesh of camera-facing dots, path + clock in
 *                     attributes, positions computed in the vertex shader; max 6 trails at once).
 *  3. CONSTRUCTION    room.placed: scaffolding + a crane rise on the plot (cream line work, one LineSegments), the
 *                     building assembles floor by floor (C-2's construct with ms + steps), sparks fly off the build
 *                     front and a confetti of light bursts over the plot when it is done (one InstancedMesh). Built
 *                     on demand, disposed afterwards.
 *
 * Every mesh is hidden while it has nothing to show (0 draw calls in the perf run). No per-frame allocations.
 * Palette: Active teal #72C6BD, Signs gold #F2C06B, Outline cream #F4F1E9 only; intensities capped (no blow-out).
 */
import * as THREE from "three";
import type { LiveRoom } from "@/lib/rooms";

type P3 = { x: number; y: number; z: number };
export type Tier = 0 | 1 | 2 | 3 | 4;

export type LifeMap = {
  camera: () => THREE.Camera;
  requestRender: () => void;
  setAnimating: (on: boolean) => void;
  onFrame: (cb: (dt: number, t: number) => void) => () => void;
  timeUniform: { value: number };
  cellSize: number;
  camera3?: { flyTo: (target: P3, opts?: { distance?: number; tilt?: number; ms?: number }) => Promise<void> };
};
export type LifeBlocks = {
  info: (slug: string) => { base: P3; top: P3; w: number; d: number; h: number; floors: number } | null;
  construct: (slugOrRoom: string | LiveRoom, opts?: { ms?: number; steps?: number }) => number;
  /** CSS px box of a building (C-2) */
  screenBox?: (slug: string) => { x: number; y: number; width: number; height: number } | null;
  readonly focused: string | null;
};
export type LifeSceneOptions = {
  map: LifeMap;
  blocks: LifeBlocks;
  tier: Tier;
  reducedMotion: boolean;
  /** CSS px viewport (headcount chips) */
  viewport: () => { width: number; height: number };
  /** DOM container for the headcount chips (absolutely positioned, pointer-events none) */
  chipRoot?: HTMLElement | null;
};

export type LifeScene = {
  /** slug -> people inside (replaces the whole table) */
  setPresence: (counts: Record<string, number>) => void;
  /** a visitor just walked in: light trail plaza -> building */
  visitor: (slug: string) => void;
  /** room.placed spectacle; resolves to the ms until the building is complete */
  construct: (slug: string) => number;
  setTier: (t: Tier) => void;
  /** re-read building boxes (vote floors, new rooms) */
  refresh: () => void;
  stats: () => { pulses: number; trails: number; building: boolean };
  dispose: () => void;
};

const TEAL = new THREE.Color(0x72c6bd);
const GOLD = new THREE.Color(0xf2c06b);
const CREAM = new THREE.Color(0xf4f1e9);

const MAX_PULSE = 48;
const MAX_TRAILS = 6;
const TRAIL_DOTS = 34;
const SPARKS = 72;
const CONFETTI = 120;
/** spectacle timing (s) */
const RISE_S = 0.9;
const BUILD_S = 6.4;
const CONFETTI_S = 2.8;
const HOLD_S = 1.6;
const SINK_S = 1.1;

/* ------------------------------------------------------------------ GLSL */

const PULSE_VERT = /* glsl */ `
attribute vec4 aPulse; // intensity 0..1, seed, t0 (fade in), crowd (0..1)
varying vec3 vLocal;
varying vec3 vSize;
varying vec4 vP;
void main() {
  vLocal = position;
  vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vP = aPulse;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
}
`;
const PULSE_FRAG = /* glsl */ `
uniform float uTime;
uniform float uGain;
uniform float uAnim;
uniform vec3 uTeal;
varying vec3 vLocal;
varying vec3 vSize;
varying vec4 vP;
void main() {
  // distance (m) to the nearest box edge: on a face one axis is ~0, the middle of the three is the edge distance
  vec3 q = vec3((0.5 - abs(vLocal.x)) * vSize.x, min(vLocal.y, 1.0 - vLocal.y) * vSize.y, (0.5 - abs(vLocal.z)) * vSize.z);
  float mn = min(q.x, min(q.y, q.z));
  float mx = max(q.x, max(q.y, q.z));
  float e = q.x + q.y + q.z - mn - mx;
  float aa = max(fwidth(e), 1e-4);
  float w = max(0.45, aa * 1.2);
  float line = 1.0 - smoothstep(w, w + aa * 1.5, e);
  float halo = exp(-e / max(2.4, aa * 6.0)) * 0.42;
  // heartbeat (lub-dub every ~1.7 s), a scan band rising the edges
  float ph = fract(uTime * 0.6 + vP.y);
  float beat = mix(0.55, exp(-ph * 10.0) + 0.6 * exp(-abs(ph - 0.2) * 16.0), uAnim);
  float sy = fract(uTime * 0.28 + vP.y * 3.1);
  float scan = uAnim * smoothstep(0.07, 0.0, abs(vLocal.y - sy)) * (1.0 - vLocal.y);
  float fade = clamp((uTime - vP.z) / 0.8, 0.0, 1.0);
  float I = (line * (0.45 + 0.75 * beat) + halo * (0.35 + beat) + scan * (line * 0.8 + 0.12)) * vP.x * fade * uGain;
  // the ground edges stay quiet (no ring blow-out on the street)
  I *= mix(0.45, 1.0, smoothstep(0.0, 0.08, vLocal.y));
  if (I < 0.004) discard;
  gl_FragColor = vec4(min(uTeal * I, vec3(0.78)), 1.0);
}
`;

const DOT_VERT = /* glsl */ `
attribute vec4 aA; // trail: p0.xz p1.xz      spark/confetti: origin xyz, kind (1 spark, 2 confetti)
attribute vec4 aB; // trail: p2.xz p3.xz      spark/confetti: velocity xyz, seed
attribute vec4 aC; // trail: t0, dur, k, y    spark/confetti: t0, dur (build / life), height, period
uniform float uTime;
uniform float uViewportH;
uniform float uMode; // 0 trails, 1 particles
varying float vI;
varying vec2 vUv;
varying float vKind;
vec2 alongPath(float d, float l1, float l2) {
  if (d < l1) return mix(aA.xy, aA.zw, d / max(l1, 1e-3));
  d -= l1;
  if (d < l2) return mix(aA.zw, aB.xy, d / max(l2, 1e-3));
  d -= l2;
  return mix(aB.xy, aB.zw, clamp(d / max(distance(aB.xy, aB.zw), 1e-3), 0.0, 1.0));
}
float h1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void main() {
  vUv = uv;
  vec3 p = vec3(0.0);
  float size = 0.0;
  vI = 0.0;
  vKind = 0.0;
  if (uMode < 0.5) {
    float l1 = distance(aA.xy, aA.zw), l2 = distance(aA.zw, aB.xy), l3 = distance(aB.xy, aB.zw);
    float L = l1 + l2 + l3;
    float prog = (uTime - aC.x) / max(aC.y, 0.01);
    float tl = min(0.4, 70.0 / max(L, 1.0));
    float s = prog * (1.0 + tl) - aC.z * tl;
    float on = step(0.0, s) * step(s, 1.0) * step(0.0, aC.y);
    p = vec3(0.0, aC.w, 0.0);
    p.xz = alongPath(clamp(s, 0.0, 1.0) * L, l1, l2);
    float k = aC.z;
    // comet: a bright head, a tail that thins out
    vI = on * (pow(1.0 - k, 1.4) * 0.9 + step(k, 0.001) * 0.6) * (0.55 + 0.45 * smoothstep(1.0, 0.85, s));
    size = mix(4.2, 1.4, k) * on;
    vKind = 0.0;
  } else {
    float kind = aA.w;
    float t = uTime - aC.x;
    vKind = kind;
    if (kind < 1.5) {
      // spark: re-emitted every period from the current build front while the building rises
      float per = aC.w;
      float cyc = floor((t - aB.w * per) / per);
      float tb = cyc * per + aB.w * per;
      float age = t - tb;
      float bf = clamp(tb / aC.y, 0.0, 1.0);
      float live = step(0.0, tb) * step(tb, aC.y) * step(0.0, age) * step(age, per);
      vec3 v = aB.xyz * (0.7 + 0.6 * h1(aB.w * 91.0 + cyc));
      p = aA.xyz + vec3(0.0, bf * aC.z, 0.0) + v * age + vec3(0.0, -9.8 * age * age, 0.0);
      vI = live * (1.0 - age / per) * 1.1;
      size = 1.1 * live;
    } else {
      // confetti of light over the plot
      float life = aC.y;
      float live = step(0.0, t) * step(t, life);
      float u = clamp(t / life, 0.0, 1.0);
      float drag = 1.0 - exp(-t * 1.8);
      vec3 v = aB.xyz;
      p = aA.xyz + v * drag / 1.8 + vec3(0.0, -6.0 * u * u * life, 0.0);
      // a slow flutter
      p.x += sin(t * 5.0 + aB.w * 40.0) * 1.2 * u;
      p.z += cos(t * 4.0 + aB.w * 30.0) * 1.2 * u;
      float tw = 0.65 + 0.35 * sin(t * 13.0 + aB.w * 60.0);
      vI = live * (1.0 - u * u) * tw * 1.15;
      size = mix(2.8, 1.5, u) * live;
    }
  }
  vec4 cc = projectionMatrix * viewMatrix * vec4(p, 1.0);
  // world size, but never under ~2.5 css px (readable far out) — and never more than 4x the world size
  float wpp = cc.w * 2.0 / (projectionMatrix[1][1] * uViewportH);
  float s2 = size > 0.0 ? clamp(3.4 * wpp, size, size * 4.0) : 0.0;
  vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 wp = p + (camR * position.x + camU * position.y) * s2;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;
const DOT_FRAG = /* glsl */ `
uniform vec3 uTeal;
uniform vec3 uGold;
uniform vec3 uCream;
uniform float uGain;
uniform float uMode;
varying float vI;
varying vec2 vUv;
varying float vKind;
void main() {
  if (vI < 0.003) discard;
  vec2 c = vUv - 0.5;
  float r = length(c) * 2.0;
  float core = exp(-r * r * 5.0);
  if (core < 0.01) discard;
  vec3 col = uTeal;
  if (uMode > 0.5) col = vKind < 1.5 ? mix(uGold, uCream, 0.35) : (fract(vUv.x * 0.0 + vKind) > 0.5 ? uGold : uTeal);
  gl_FragColor = vec4(min(col * core * vI * uGain, vec3(0.8)), 1.0);
}
`;

const SCAF_VERT = /* glsl */ `
attribute float aH; // height of this vertex as a fraction of the cage (0..1)
attribute float aKind; // 0 scaffold, 1 floor ring, 2 crane (the crane is moved by its own transforms)
uniform float uRise;
uniform float uSink;
varying float vH;
varying float vKind;
void main() {
  vH = aH;
  vKind = aKind;
  vec3 p = position;
  // the cage grows out of the ground, and folds back into it at the end
  if (aKind < 1.5) p.y *= uRise * (1.0 - uSink);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;
const SCAF_FRAG = /* glsl */ `
uniform vec3 uTeal;
uniform vec3 uGold;
uniform vec3 uCream;
uniform float uBuild;
uniform float uSink;
uniform float uTime;
varying float vH;
varying float vKind;
void main() {
  float fade = 1.0 - uSink;
  vec3 col = uCream * 0.5;
  if (vKind > 1.5) col = uCream * 0.62;
  else if (vKind > 0.5) {
    // floor rings: lit teal once the floor stands, gold at the build front
    float done = step(vH, uBuild);
    float front = exp(-abs(vH - uBuild) * 26.0);
    col = mix(uCream * 0.28, uTeal * 0.75, done) + uGold * front * 0.9;
  } else col = mix(uCream * 0.36, uCream * 0.5, step(vH, uBuild));
  gl_FragColor = vec4(min(col * fade, vec3(0.8)), fade);
}
`;

/* ------------------------------------------------------------------ helpers */

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const expoOut = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

function quadGeometry(count: number, attrs: string[]): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  const base = new THREE.PlaneGeometry(1, 1);
  g.index = base.index;
  g.setAttribute("position", base.getAttribute("position"));
  g.setAttribute("uv", base.getAttribute("uv"));
  for (const a of attrs) g.setAttribute(a, new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage));
  g.instanceCount = 0;
  return g;
}

/** the path plaza -> building along the core grid streets (roads every cell on x and z, the hub plaza at 0,0) */
function streetPath(bx: number, bz: number, w: number, d: number, cell: number): [number, number, number, number, number, number, number, number] {
  const alongX = Math.abs(bx) >= Math.abs(bz);
  // a = the main axis (leave the plaza on the arterial), b = the cross axis
  const a = alongX ? bx : bz;
  const b = alongX ? bz : bx;
  const sa = a >= 0 ? 1 : -1;
  const sb = b >= 0 ? 1 : -1;
  const half = (alongX ? w : d) / 2;
  const startA = sa * cell * 1.1; // plaza edge on the arterial (road through the hub, 0 on the cross axis)
  const road = a - sa * cell * 0.5; // the street on the plaza side of the building
  const P = [startA, 0, road, 0, road, b, a - sa * (half + 1.5), b];
  // a building right next to the arterial: the turn collapses (fine), never run backwards into the plaza
  if (Math.abs(road) < Math.abs(startA)) P[2] = P[4] = startA;
  void sb;
  if (alongX) return P as [number, number, number, number, number, number, number, number];
  return [P[1], P[0], P[3], P[2], P[5], P[4], P[7], P[6]];
}

/* ------------------------------------------------------------------ mount */

export function mountLifeScene(layerRoot: THREE.Object3D, opts: LifeSceneOptions): LifeScene {
  const { map, blocks } = opts;
  let tier = opts.tier;
  const reduced = opts.reducedMotion;
  const cell = map.cellSize || 40;
  const time = map.timeUniform;
  const shared = (layerRoot.userData?.holoShared ?? {}) as { uViewportH?: { value: number } };
  const viewportH = shared.uViewportH ?? { value: opts.viewport().height || 900 };
  const gain = { value: 1 };
  const anim = { value: tier >= 2 && !reduced ? 1 : 0 };
  const applyGain = () => {
    // tiers with bloom get a little less (bloom adds the halo), no tier blows out
    gain.value = tier >= 2 ? 0.8 : 1.0;
    anim.value = tier >= 2 && !reduced ? 1 : 0;
  };
  applyGain();

  const root = new THREE.Group();
  root.name = "holo-life";
  layerRoot.add(root);

  /* ---------- 1. presence pulse ---------- */
  const pulseGeo = new THREE.BoxGeometry(1, 1, 1);
  pulseGeo.translate(0, 0.5, 0);
  const aPulse = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PULSE * 4), 4).setUsage(THREE.DynamicDrawUsage);
  pulseGeo.setAttribute("aPulse", aPulse);
  const pulseMat = new THREE.ShaderMaterial({
    vertexShader: PULSE_VERT,
    fragmentShader: PULSE_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: { uTime: time, uGain: gain, uAnim: anim, uTeal: { value: TEAL } },
  });
  const pulse = new THREE.InstancedMesh(pulseGeo, pulseMat, MAX_PULSE);
  pulse.name = "holo-life:pulse";
  pulse.frustumCulled = false;
  pulse.count = 0;
  pulse.visible = false;
  pulse.renderOrder = 6;
  root.add(pulse);

  let counts: Record<string, number> = {};
  const pulseT0 = new Map<string, number>();
  const m4 = new THREE.Matrix4();
  const writePulses = () => {
    let n = 0;
    const A = aPulse.array as Float32Array;
    for (const slug of Object.keys(counts)) {
      const c = counts[slug];
      if (!(c > 0) || n >= MAX_PULSE) continue;
      const i = blocks.info(slug);
      if (!i) continue;
      if (!pulseT0.has(slug)) pulseT0.set(slug, time.value);
      const pad = 1.2;
      m4.makeScale(i.w + pad, i.h + 0.6, i.d + pad);
      m4.setPosition(i.base.x, i.base.y - 0.05, i.base.z);
      pulse.setMatrixAt(n, m4);
      const o = n * 4;
      A[o] = c >= 5 ? 1 : c >= 2 ? 0.82 : 0.62;
      A[o + 1] = (slug.length * 0.137 + slug.charCodeAt(0) * 0.071) % 1;
      A[o + 2] = pulseT0.get(slug)!;
      A[o + 3] = Math.min(1, c / 8);
      n++;
    }
    for (const s of [...pulseT0.keys()]) if (!(counts[s] > 0)) pulseT0.delete(s);
    pulse.count = n;
    pulse.visible = n > 0;
    pulse.instanceMatrix.needsUpdate = true;
    aPulse.needsUpdate = true;
    map.requestRender();
  };

  /* ---------- headcount chips (DOM, mid zoom) ---------- */
  const chips = new Map<string, HTMLElement>();
  const v3 = new THREE.Vector3();
  const writeChips = () => {
    const rootEl = opts.chipRoot;
    if (!rootEl) return;
    for (const [slug, el] of chips)
      if (!(counts[slug] > 0)) {
        el.remove();
        chips.delete(slug);
      }
    for (const slug of Object.keys(counts)) {
      const c = counts[slug];
      if (!(c > 0)) continue;
      let el = chips.get(slug);
      if (!el) {
        el = document.createElement("div");
        el.className = "life-chip";
        el.setAttribute("aria-hidden", "true");
        el.innerHTML = '<i></i><b></b>';
        rootEl.appendChild(el);
        chips.set(slug, el);
      }
      (el.lastChild as HTMLElement).textContent = String(c);
      el.title = `${c} inside`;
    }
    placeChips();
  };
  const placeChips = () => {
    if (!chips.size) return;
    const cam = map.camera() as THREE.PerspectiveCamera;
    const vp = opts.viewport();
    const focused = blocks.focused;
    for (const [slug, el] of chips) {
      const i = blocks.info(slug);
      if (!i || focused) {
        el.style.opacity = "0";
        continue;
      }
      const box = blocks.screenBox?.(slug) ?? null;
      // mid zoom only: hidden far out (the pulse reads there) and very close (the room view / signs take over)
      const dist = cam.position.distanceTo(v3.set(i.top.x, i.top.y, i.top.z));
      v3.project(cam);
      const on = v3.z < 1 && dist > 90 && dist < 1500 && Math.abs(v3.x) < 1.05 && Math.abs(v3.y) < 1.05;
      if (!on) {
        el.style.opacity = "0";
        continue;
      }
      // right of the building, a third down (the rooftop sign + name stay clear); roof centre as a fallback
      const x = box ? box.x + box.width + 6 : ((v3.x + 1) / 2) * vp.width;
      const y = box ? box.y + box.height * 0.32 : ((1 - v3.y) / 2) * vp.height - 4;
      el.style.transform = box ? `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translateY(-50%)` : `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      el.style.opacity = "1";
    }
  };

  /* ---------- 2 + 3. dots: trails (mode 0) and sparks / confetti (mode 1) ---------- */
  const mkDots = (count: number, mode: number, name: string) => {
    const geo = quadGeometry(count, ["aA", "aB", "aC"]);
    const mat = new THREE.ShaderMaterial({
      vertexShader: DOT_VERT,
      fragmentShader: DOT_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: time, uViewportH: viewportH, uMode: { value: mode }, uGain: gain, uTeal: { value: TEAL }, uGold: { value: GOLD }, uCream: { value: CREAM } },
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 7;
    root.add(mesh);
    return { geo, mat, mesh };
  };
  const trails = mkDots(MAX_TRAILS * TRAIL_DOTS, 0, "holo-life:trails");
  trails.geo.instanceCount = MAX_TRAILS * TRAIL_DOTS;
  // mark every dot "not started" (dur < 0 hides it)
  {
    const C = trails.geo.getAttribute("aC").array as Float32Array;
    for (let i = 0; i < MAX_TRAILS * TRAIL_DOTS; i++) C[i * 4 + 1] = -1;
  }
  let trailSlot = 0;
  let trailsLive = 0;
  let trailUntil = 0;
  const pendingTrails: { slot: number; path: number[]; dur: number; y: number }[] = [];

  /* ---------- animation bookkeeping (setAnimating has counter semantics) ---------- */
  let animOn = false;
  const wantAnim = () => trailsLive > 0 || !!build;
  const syncAnim = () => {
    const w = wantAnim();
    if (w !== animOn) {
      animOn = w;
      map.setAnimating(w);
    }
  };

  function visitor(slug: string) {
    if (reduced) return;
    const i = blocks.info(slug);
    if (!i) return;
    const path = streetPath(i.base.x, i.base.z, i.w, i.d, cell);
    let L = 0;
    for (let k = 0; k < 6; k += 2) L += Math.hypot(path[k + 2] - path[k], path[k + 3] - path[k + 1]);
    const dur = Math.min(4.2, Math.max(1.6, L / 110));
    pendingTrails.push({ slot: trailSlot, path, dur, y: (i.base.y || 0) + 1.2 });
    trailSlot = (trailSlot + 1) % MAX_TRAILS;
    trailsLive++;
    trails.mesh.visible = true;
    syncAnim();
    map.requestRender();
  }

  /* ---------- construction ---------- */
  type Build = {
    slug: string;
    t0: number | null;
    started: number;
    group: THREE.Group;
    lines: THREE.LineSegments;
    lineMat: THREE.ShaderMaterial;
    jib: THREE.Object3D;
    hook: THREE.Object3D;
    mast: THREE.Object3D;
    mastH: number;
    reach: number;
    cable: THREE.Object3D;
    dots: ReturnType<typeof mkDots>;
    h: number;
    floors: number;
    ms: number;
  };
  let build: Build | null = null;

  function scaffoldGeometry(w: number, d: number, h: number, floors: number) {
    const pos: number[] = [];
    const hh: number[] = [];
    const kind: number[] = [];
    const H = h + 3;
    const seg = (a: [number, number, number], b: [number, number, number], k: number) => {
      pos.push(...a, ...b);
      hh.push(a[1] / H, b[1] / H);
      kind.push(k, k);
    };
    const x0 = -w / 2 - 2.2, x1 = w / 2 + 2.2, z0 = -d / 2 - 2.2, z1 = d / 2 + 2.2;
    const corners: [number, number][] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    // uprights (corners + mid posts)
    const posts: [number, number][] = [...corners, [0, z0], [x1, 0], [0, z1], [x0, 0]];
    for (const [x, z] of posts) seg([x, 0, z], [x, H, z], 0);
    // floor rings (one per floor band) + cross braces between them
    const n = Math.max(2, floors + 1);
    for (let f = 0; f <= n; f++) {
      const y = (f / n) * H;
      for (let c = 0; c < 4; c++) {
        const [ax, az] = corners[c];
        const [bx, bz] = corners[(c + 1) % 4];
        seg([ax, y, az], [bx, y, bz], 1);
        if (f < n) {
          const y2 = ((f + 1) / n) * H;
          const mx = (ax + bx) / 2, mz = (az + bz) / 2;
          // an X brace on alternating halves of each side
          if ((f + c) % 2 === 0) seg([ax, y, az], [mx, y2, mz], 0);
          else seg([mx, y, mz], [bx, y2, bz], 0);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("aH", new THREE.Float32BufferAttribute(hh, 1));
    geo.setAttribute("aKind", new THREE.Float32BufferAttribute(kind, 1));
    return { geo, H };
  }

  function craneParts(H: number, w: number) {
    // a lattice mast (two faces), a jib + counter-jib on a slewing top, a hook on a cable
    const mastH = H * 1.25 + 8;
    const jibL = w * 1.25 + 10;
    const s = 1.4;
    const mast: number[] = [];
    const mh: number[] = [];
    const push = (a: number[], b: number[]) => {
      mast.push(...a, ...b);
      mh.push(a[1] / mastH, b[1] / mastH);
    };
    for (const [x, z] of [[-s, -s], [s, -s], [s, s], [-s, s]]) push([x, 0, z], [x, mastH, z]);
    const steps = Math.max(4, Math.round(mastH / 4));
    for (let i = 0; i < steps; i++) {
      const y0 = (i / steps) * mastH, y1 = ((i + 1) / steps) * mastH;
      const sg = i % 2 ? 1 : -1;
      push([-s, y0, sg * s], [s, y1, sg * s]);
      push([sg * s, y0, -s], [sg * s, y1, s]);
    }
    const mastGeo = new THREE.BufferGeometry();
    mastGeo.setAttribute("position", new THREE.Float32BufferAttribute(mast, 3));
    mastGeo.setAttribute("aH", new THREE.Float32BufferAttribute(mh, 1));
    mastGeo.setAttribute("aKind", new THREE.Float32BufferAttribute(new Array(mh.length).fill(2), 1));

    const jib: number[] = [];
    const lineJ = (a: number[], b: number[]) => jib.push(...a, ...b);
    const top = 3.2;
    lineJ([-jibL * 0.32, 0, -0.9], [jibL, 0, -0.9]);
    lineJ([-jibL * 0.32, 0, 0.9], [jibL, 0, 0.9]);
    lineJ([0, top, 0], [jibL, 0, 0]);
    lineJ([0, top, 0], [-jibL * 0.32, 0, 0]);
    lineJ([0, 0, 0], [0, top, 0]);
    const segs = 8;
    for (let i = 0; i < segs; i++) {
      const x0 = (i / segs) * jibL, x1 = ((i + 1) / segs) * jibL;
      lineJ([x0, 0, i % 2 ? 0.9 : -0.9], [x1, 0, i % 2 ? -0.9 : 0.9]);
    }
    // counterweight box
    const cw = [-jibL * 0.32, -jibL * 0.22];
    for (const x of cw) {
      lineJ([x, -2.2, -1.1], [x, 0, -1.1]);
      lineJ([x, -2.2, 1.1], [x, 0, 1.1]);
      lineJ([x, -2.2, -1.1], [x, -2.2, 1.1]);
    }
    lineJ([cw[0], -2.2, -1.1], [cw[1], -2.2, -1.1]);
    lineJ([cw[0], -2.2, 1.1], [cw[1], -2.2, 1.1]);
    const jibGeo = new THREE.BufferGeometry();
    jibGeo.setAttribute("position", new THREE.Float32BufferAttribute(jib, 3));
    jibGeo.setAttribute("aH", new THREE.Float32BufferAttribute(new Array(jib.length / 3).fill(0.0), 1));
    jibGeo.setAttribute("aKind", new THREE.Float32BufferAttribute(new Array(jib.length / 3).fill(2), 1));

    const hookGeo = new THREE.BufferGeometry();
    hookGeo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, -1, 0, -1, -1, 0, 1, -1, 0, -1, -1, 0, 0, -2.4, 0, 1, -1, 0, 0, -2.4, 0], 3));
    hookGeo.setAttribute("aH", new THREE.Float32BufferAttribute(new Array(8).fill(0), 1));
    hookGeo.setAttribute("aKind", new THREE.Float32BufferAttribute(new Array(8).fill(2), 1));
    return { mastGeo, jibGeo, hookGeo, mastH, jibL };
  }

  function construct(slug: string): number {
    if (reduced) return blocks.construct(slug);
    const i0 = blocks.info(slug);
    if (!i0) return blocks.construct(slug);
    endBuild();
    const floors = Math.max(1, i0.floors);
    // the building assembles floor by floor under the scaffold (C-2 construct with ms + steps)
    const ms = blocks.construct(slug, { ms: BUILD_S * 1000, steps: floors + 1 });
    const i = blocks.info(slug) ?? i0;
    const h = Math.max(i.h, 8);
    const group = new THREE.Group();
    group.name = "holo-life:construction";
    group.position.set(i.base.x, i.base.y || 0, i.base.z);
    const lineMat = new THREE.ShaderMaterial({
      vertexShader: SCAF_VERT,
      fragmentShader: SCAF_FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: { uRise: { value: 0 }, uBuild: { value: 0 }, uSink: { value: 0 }, uTime: time, uTeal: { value: TEAL }, uGold: { value: GOLD }, uCream: { value: CREAM } },
    });
    const sc = scaffoldGeometry(i.w, i.d, h, floors);
    const lines = new THREE.LineSegments(sc.geo, lineMat);
    lines.frustumCulled = false;
    group.add(lines);
    const cr = craneParts(sc.H, i.w);
    const mast = new THREE.LineSegments(cr.mastGeo, lineMat);
    mast.frustumCulled = false;
    // the crane stands at the plot's corner (away from the plaza), the jib swings over the building
    const sx = i.base.x >= 0 ? 1 : -1;
    const sz = i.base.z >= 0 ? 1 : -1;
    const cx = sx * (i.w / 2 + 6);
    const cz = sz * (i.d / 2 + 6);
    mast.position.set(cx, 0, cz);
    group.add(mast);
    const slew = new THREE.Group();
    slew.position.set(cx, cr.mastH, cz);
    slew.rotation.y = Math.atan2(cz, -cx); // local +x (the jib) points at the plot centre
    const jib = new THREE.LineSegments(cr.jibGeo, lineMat);
    jib.frustumCulled = false;
    slew.add(jib);
    const hook = new THREE.LineSegments(cr.hookGeo, lineMat);
    hook.frustumCulled = false;
    slew.add(hook);
    const cableGeo = new THREE.BufferGeometry();
    cableGeo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, -1, 0], 3));
    cableGeo.setAttribute("aH", new THREE.Float32BufferAttribute([0, 0], 1));
    cableGeo.setAttribute("aKind", new THREE.Float32BufferAttribute([2, 2], 1));
    const cable = new THREE.LineSegments(cableGeo, lineMat);
    cable.frustumCulled = false;
    slew.add(cable);
    group.add(slew);
    for (const o of [lines, mast, jib, hook, cable]) o.renderOrder = 5;
    root.add(group);

    // sparks (from the build front) + confetti (burst over the plot when it is done)
    const dots = mkDots(SPARKS + CONFETTI, 1, "holo-life:sparks");
    const A = dots.geo.getAttribute("aA").array as Float32Array;
    const B = dots.geo.getAttribute("aB").array as Float32Array;
    const C = dots.geo.getAttribute("aC").array as Float32Array;
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const bx = i.base.x, by = i.base.y || 0, bz = i.base.z;
    for (let k = 0; k < SPARKS; k++) {
      const o = k * 4;
      // a point on the building's perimeter
      const side = k % 4;
      const u = rnd() - 0.5;
      const px = side === 0 ? -i.w / 2 : side === 1 ? i.w / 2 : u * i.w;
      const pz = side === 2 ? -i.d / 2 : side === 3 ? i.d / 2 : u * i.d;
      A[o] = bx + px; A[o + 1] = by + 0.4; A[o + 2] = bz + pz; A[o + 3] = 1;
      const out = 4 + rnd() * 5;
      const nx = side === 0 ? -1 : side === 1 ? 1 : (rnd() - 0.5) * 0.6;
      const nz = side === 2 ? -1 : side === 3 ? 1 : (rnd() - 0.5) * 0.6;
      B[o] = nx * out; B[o + 1] = 2 + rnd() * 5; B[o + 2] = nz * out; B[o + 3] = rnd();
      C[o] = 0; C[o + 1] = BUILD_S; C[o + 2] = h; C[o + 3] = 0.55 + rnd() * 0.5;
    }
    for (let k = SPARKS; k < SPARKS + CONFETTI; k++) {
      const o = k * 4;
      A[o] = bx + (rnd() - 0.5) * i.w * 0.6; A[o + 1] = by + h + 6 + rnd() * 6; A[o + 2] = bz + (rnd() - 0.5) * i.d * 0.6; A[o + 3] = 2 + (k % 3 === 0 ? 0.6 : 0);
      const a = rnd() * Math.PI * 2;
      const sp = 10 + rnd() * 26;
      B[o] = Math.cos(a) * sp; B[o + 1] = 16 + rnd() * 30; B[o + 2] = Math.sin(a) * sp; B[o + 3] = rnd();
      C[o] = BUILD_S; C[o + 1] = CONFETTI_S * (0.7 + rnd() * 0.5); C[o + 2] = 0; C[o + 3] = 0;
    }
    dots.geo.instanceCount = SPARKS + CONFETTI;
    dots.mesh.visible = true;
    build = { slug, t0: null, started: performance.now(), group, lines, lineMat, jib: slew, hook, mast, mastH: cr.mastH, reach: Math.hypot(cx, cz) * 0.8, cable, dots, h: sc.H, floors, ms };
    mast.scale.y = 0.001;
    slew.position.y = 0.001;
    syncAnim();
    map.requestRender();
    return ms;
  }

  function endBuild() {
    if (!build) return;
    root.remove(build.group);
    root.remove(build.dots.mesh);
    build.group.traverse((o) => (o as THREE.LineSegments).geometry?.dispose?.());
    build.lineMat.dispose();
    build.dots.geo.dispose();
    build.dots.mat.dispose();
    build = null;
    syncAnim();
  }

  /* ---------- per frame (only while something runs; the pulse rides the shared time) ---------- */
  const offFrame = map.onFrame((dt, t) => {
    placeChips();
    // inside a room view the building is cut open: no pulse over it (or anywhere, the veil covers the city)
    const showPulse = pulse.count > 0 && !blocks.focused;
    if (pulse.visible !== showPulse) pulse.visible = showPulse;
    if (pendingTrails.length) {
      const A = trails.geo.getAttribute("aA") as THREE.InstancedBufferAttribute;
      const B = trails.geo.getAttribute("aB") as THREE.InstancedBufferAttribute;
      const C = trails.geo.getAttribute("aC") as THREE.InstancedBufferAttribute;
      const a = A.array as Float32Array, b = B.array as Float32Array, c = C.array as Float32Array;
      for (const p of pendingTrails) {
        for (let k = 0; k < TRAIL_DOTS; k++) {
          const o = (p.slot * TRAIL_DOTS + k) * 4;
          a[o] = p.path[0]; a[o + 1] = p.path[1]; a[o + 2] = p.path[2]; a[o + 3] = p.path[3];
          b[o] = p.path[4]; b[o + 1] = p.path[5]; b[o + 2] = p.path[6]; b[o + 3] = p.path[7];
          c[o] = t; c[o + 1] = p.dur; c[o + 2] = k / (TRAIL_DOTS - 1); c[o + 3] = p.y;
        }
        trailUntil = Math.max(trailUntil, t + p.dur * 1.45 + 0.1);
      }
      pendingTrails.length = 0;
      A.needsUpdate = B.needsUpdate = C.needsUpdate = true;
    }
    if (trailsLive > 0 && t > trailUntil) {
      trailsLive = 0;
      trails.mesh.visible = false;
      syncAnim();
    }
    if (build) {
      if (build.t0 === null) {
        build.t0 = t;
        const C = build.dots.geo.getAttribute("aC") as THREE.InstancedBufferAttribute;
        const c = C.array as Float32Array;
        for (let k = 0; k < SPARKS + CONFETTI; k++) c[k * 4] += t;
        C.needsUpdate = true;
      }
      const e = t - build.t0;
      const u = build.lineMat.uniforms;
      u.uRise.value = expoOut(clamp01(e / RISE_S));
      // the build front, floor by floor (same stepping as C-2's construct)
      const ub = clamp01(e / BUILD_S);
      const n = build.floors + 1;
      const k = Math.min(n - 1, Math.floor(ub * n));
      const f = clamp01((ub * n - k - 0.1) / 0.6);
      u.uBuild.value = ub >= 1 ? 1 : (k + 1 - Math.pow(1 - f, 3)) / n;
      const endAt = BUILD_S + CONFETTI_S * 0.4 + HOLD_S;
      u.uSink.value = clamp01((e - endAt) / SINK_S);
      // the crane telescopes up with the cage (a beat later), slews a little while it lifts, the hook rides the build front
      const cr = expoOut(clamp01((e - 0.25) / RISE_S)) * (1 - u.uSink.value);
      build.mast.scale.y = Math.max(0.001, cr);
      build.jib.position.y = build.mastH * Math.max(0.001, cr);
      build.jib.visible = cr > 0.02;
      build.jib.rotation.y += Math.sin(e * 0.7) * 0.25 * dt;
      build.hook.position.set(build.reach, Math.min(-2, u.uBuild.value * build.h + 4 - build.jib.position.y), 0);
      build.cable.position.set(build.reach, 0, 0);
      build.cable.scale.y = Math.max(0.01, -build.hook.position.y);
      if (e > endAt + SINK_S + CONFETTI_S) endBuild();
    }
  });

  return {
    setPresence(next) {
      counts = { ...next };
      writePulses();
      writeChips();
    },
    visitor,
    construct,
    setTier(t) {
      tier = t;
      applyGain();
      map.requestRender();
    },
    refresh() {
      writePulses();
      placeChips();
    },
    stats: () => ({ pulses: pulse.count, trails: trailsLive, building: !!build }),
    dispose() {
      offFrame();
      endBuild();
      if (animOn) map.setAnimating(false);
      animOn = false;
      for (const el of chips.values()) el.remove();
      chips.clear();
      layerRoot.remove(root);
      pulseGeo.dispose();
      pulseMat.dispose();
      trails.geo.dispose();
      trails.mat.dispose();
    },
  };
}

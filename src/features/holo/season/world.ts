/**
 * F-2 SEASONS — the Christmas layer of the HOLO world (map.layer("season")). Loaded only when a season turns on.
 *
 *   draw calls when on: snow (tiers 2+) 1 · lights 1 (string lights, tree lights, gold star, sign wreaths) · tree rings 1
 *   when off: the layer is invisible (0 draw calls) and `uSnow` is 0 (the cap term in the city shaders early-outs).
 *
 * Everything animates from the map's ONE time uniform on its capped ambient frames (render on demand), positions are
 * built once (wreaths again when the rooms change), no per-frame allocations, dt clamped by the map, exponential
 * easing for the on/off fade. Palette: Outline cream, Signs gold, Active teal + a touch of red for the season.
 */
import * as THREE from "three";
import type { LiveRoom } from "@/lib/rooms";
import type { Tier } from "@/components/world/holo/contract";
import type { District } from "@/features/holo/map/district";
import { seasonUniforms } from "./uniforms";
import type { Season } from "./types";

export type SeasonMap = {
  layer: (name: string) => THREE.Group;
  renderer: THREE.WebGLRenderer;
  requestRender: () => void;
  onFrame: (cb: (dt: number, t: number) => void) => () => void;
  timeUniform: { value: number };
  /** HoloMapExtra extras (optional: the layer degrades without them) */
  shared?: { uFocus?: { value: THREE.Vector3 }; uViewR?: { value: number }; uDayLight?: { value: THREE.Vector4 } };
  district?: District;
  /** to find C-8's cloud layer ("holo:clouds"): its `uFrost` uniform, when present, follows the season fade */
  scene?: THREE.Scene;
};
export type SeasonBlocks = {
  readonly focused: string | null;
  info: (slug: string) => { top: { x: number; y: number; z: number }; w?: number; d?: number } | null;
};
export type SeasonWorld = {
  set: (s: Season) => void;
  update: (rooms: LiveRoom[]) => void;
  setTier: (t: Tier) => void;
  stats: () => { snow: number; lights: number; treeSegs: number; visible: boolean; fade: number };
  dispose: () => void;
};

const CELL = 40;
/** linear colours (THREE.Color converts the sRGB hexes) */
const C = {
  gold: new THREE.Color(0xf2c06b),
  cream: new THREE.Color(0xf4f1e9),
  teal: new THREE.Color(0x72c6bd),
  shadows: new THREE.Color(0x566675),
  red: new THREE.Color(0xd2504a),
  warm: new THREE.Color(0xf6d9a0),
};
const SNOW_COUNT: Record<Tier, number> = { 0: 0, 1: 0, 2: 2600, 3: 5200, 4: 8000 };

/** the Tribe Center tree: on the hub roof (hub box top incl. crown ~42 m), in our stacked-ring style */
const TREE = { x: 0, z: 0, y0: 42, h: 78, r: 25, rings: 11 };

/* ---------------------------------------------------------------- GLSL */
const LIGHT_VERT = /* glsl */ `
attribute vec4 aOff;   // kind 1: x/y in the sign plane · kind 3: angle / signed radius · z = kind · w = size (m)
attribute vec4 aCol;   // rgb (linear) · w = phase 0..1
uniform float uTime;
uniform float uFade;
uniform float uPxH;
uniform vec3 uTree;    // tree axis x, z, spin (rad/s)
varying vec3 vCol;
varying float vA;
varying float vKind;
varying float vSpin;
varying float vGain;
void main() {
  vec3 p = position;
  float kind = aOff.z;
  float far = 1.0;
  if (kind > 0.5 && kind < 1.5) {
    // sign decoration: turns (yaw) with the rooftop sign to face the camera, a hair in front of the plate
    vec2 f = cameraPosition.xz - p.xz;
    float fl = length(f);
    f = fl > 1e-3 ? f / fl : vec2(0.0, 1.0);
    vec3 right = vec3(f.y, 0.0, -f.x);
    p += right * aOff.x + vec3(0.0, aOff.y, 0.0) + vec3(f.x, 0.0, f.y) * 0.6;
    far = 1.0 - smoothstep(650.0, 1000.0, fl);
  } else if (kind > 2.5) {
    // tree light on a ring: spins round the axis (alternate rings turn the other way)
    float dir = aOff.y < 0.0 ? -1.0 : 1.0;
    float a = aOff.x + uTime * uTree.z * dir;
    p = vec3(uTree.x + cos(a) * abs(aOff.y), p.y, uTree.y + sin(a) * abs(aOff.y));
  }
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float d = max(-mv.z, 1.0);
  float px = aOff.w * projectionMatrix[1][1] * uPxH * 0.5 / d;
  float star = step(1.5, kind) * step(kind, 2.5);
  float minPx = mix(3.4, 18.0, star) * uPxH / 900.0;
  float maxPx = mix(26.0, 160.0, star) * uPxH / 900.0;
  float ps = clamp(px, minPx, maxPx);
  float ph = aCol.w * 6.2832;
  float tw = 0.7 + 0.3 * sin(uTime * (1.1 + fract(aCol.w * 7.31) * 2.2) + ph);
  // tiny far-away lights fade instead of piling up into a blob
  float small = clamp(px / minPx, 0.8, 1.0);
  vA = uFade * far * mix(tw * small, 1.0, star);
  vCol = aCol.rgb;
  vKind = kind;
  // street strings quieter than the tree + signs (many of them line the avenues)
  vGain = kind < 0.5 ? 0.95 : 1.0;
  vSpin = uTime * 0.35;
  gl_PointSize = ps;
  gl_Position = projectionMatrix * mv;
}
`;

const LIGHT_FRAG = /* glsl */ `
varying vec3 vCol;
varying float vA;
varying float vKind;
varying float vSpin;
varying float vGain;
void main() {
  if (vA < 0.004) discard;
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = length(q);
  vec3 col;
  float a;
  if (vKind > 1.5 && vKind < 2.5) {
    // gold star: five points (polar outline), cream core, soft gold halo; turns slowly
    float ang = atan(q.y, q.x) + vSpin;
    float s = abs(fract(ang * 0.795775 + 0.25) - 0.5) * 2.0; // 0 at a tip, 1 between tips
    float edge = mix(0.58, 0.25, s);
    float body = 1.0 - smoothstep(edge - 0.035, edge + 0.035, r);
    float halo = exp(-r * 4.2) * 0.55;
    col = mix(vCol * 0.85, vec3(0.95, 0.9, 0.78), (1.0 - smoothstep(0.0, 0.22, r)) * 0.55);
    a = max(body, halo);
    col = mix(vCol * 0.7, col, body);
  } else {
    if (r > 1.0) discard;
    float core = 1.0 - smoothstep(0.0, 0.5, r);
    float glow = (1.0 - r) * (1.0 - r);
    col = mix(vCol, vCol * 0.7 + vec3(0.26, 0.24, 0.2), core * core * 0.35);
    a = min(1.0, glow * 0.5 + core * 0.7);
  }
  a *= vA;
  // additive (SrcAlpha, One): colour x alpha once; capped well under white (no blow-out)
  gl_FragColor = vec4(min(col * vGain, vec3(0.9)), a);
}
`;

const TREE_VERT = /* glsl */ `
attribute vec3 aCol;
uniform float uTime;
uniform vec3 uTree;
uniform float uTreeY;
uniform float uTreeH;
varying vec3 vCol;
varying float vScan;
void main() {
  // position = (angle, y, signed radius): rings spin round the tree axis, alternate rings the other way
  float dir = position.z < 0.0 ? -1.0 : 1.0;
  float a = position.x + uTime * uTree.z * dir;
  vec3 p = vec3(uTree.x + cos(a) * abs(position.z), position.y, uTree.y + sin(a) * abs(position.z));
  // a soft scan climbing the tree every few seconds
  float sy = uTreeY + fract(uTime * 0.12) * uTreeH * 1.15;
  vScan = exp(-abs(position.y - sy) / 4.0);
  vCol = aCol;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

const TREE_FRAG = /* glsl */ `
uniform float uFade;
varying vec3 vCol;
varying float vScan;
void main() {
  vec3 c = vCol * (0.55 + 0.45 * vScan);
  gl_FragColor = vec4(min(c, vec3(0.85)) * uFade, uFade);
}
`;

const SNOW_VERT = /* glsl */ `
attribute vec4 aSeed;  // xyz 0..1 position in the box · w 0..1 (layer + phase)
uniform float uTime;
uniform float uFade;
uniform float uPxH;
uniform vec3 uFocus;
uniform float uViewR;
varying float vA;
// one snow layer: a box of side B wrapped round the focus (flakes stay anchored in the world while panning)
vec3 flake(float B, out float size) {
  float Hh = clamp(cameraPosition.y * 0.9, 40.0, B * 0.75);
  float spd = B * 0.022 * (0.6 + 0.8 * fract(aSeed.w * 13.17));
  vec3 q = aSeed.xyz * vec3(B, Hh, B);
  q.y -= uTime * spd;
  q.x += sin(uTime * 0.6 + aSeed.w * 6.2832) * B * 0.004 + uTime * B * 0.006;
  q.z += cos(uTime * 0.47 + aSeed.w * 4.1) * B * 0.003;
  vec2 o = uFocus.xz - vec2(B * 0.5);
  size = B * 0.0021 * (0.7 + 0.6 * fract(aSeed.w * 5.3));
  return vec3(o.x + mod(q.x - o.x, B), mod(q.y, Hh), o.y + mod(q.z - o.y, B));
}
void main() {
  // two layers half an octave apart, crossfaded, so zooming never makes the whole field jump at once
  float L = log2(max(uViewR * 2.4, 120.0));
  bool layerB = aSeed.w > 0.5;
  float B = layerB ? exp2(floor(L - 0.5) + 1.5) : exp2(floor(L) + 1.0);
  float wA = pow(sin(3.14159 * fract(L)), 2.0);
  float w = layerB ? 1.0 - wA : wA;
  float size;
  vec3 p = flake(B, size);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float d = max(-mv.z, 0.5);
  float px = size * projectionMatrix[1][1] * uPxH * 0.5 / d;
  gl_PointSize = clamp(px, 1.7, 7.5);
  // no giant flakes against the lens, thinner with distance
  float nearFade = smoothstep(B * 0.02, B * 0.08, d);
  vA = uFade * w * nearFade * clamp(px / 1.4, 0.35, 1.0);
  gl_Position = projectionMatrix * mv;
}
`;

const SNOW_FRAG = /* glsl */ `
uniform vec3 uSnowCol;
varying float vA;
void main() {
  if (vA < 0.01) discard;
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = dot(q, q);
  if (r > 1.0) discard;
  float a = (1.0 - r) * vA * 0.75;
  gl_FragColor = vec4(uSnowCol * 0.62 * a, a);
}
`;

/* ---------------------------------------------------------------- geometry builders */
type Lights = { pos: number[]; off: number[]; col: number[] };
function pushLight(L: Lights, x: number, y: number, z: number, kind: number, size: number, c: THREE.Color, phase: number, ox = 0, oy = 0) {
  L.pos.push(x, y, z);
  L.off.push(ox, oy, kind, size);
  L.col.push(c.r, c.g, c.b, phase);
}
const frac = (x: number) => x - Math.floor(x);
const hash = (n: number) => frac(Math.sin(n * 127.1 + 311.7) * 43758.5453);

/** string-light palette: mostly warm gold, warm cream, a touch of red, now and then teal */
function warmColour(i: number): THREE.Color {
  const k = i % 7;
  return k === 3 ? C.red : k === 5 ? C.warm : k === 6 ? C.teal : C.gold;
}

/** strings along the main avenues near the centre + round the plaza (static, built once) */
function buildStrings(L: Lights, d: District | undefined, tier: Tier) {
  const step = tier <= 1 ? 9 : 6.5;
  const span = 30; // m between "poles": each string sags in between
  const maxR = tier <= 1 ? 640 : 900;
  let n = 0;
  const string = (ax: number, az: number, bx: number, bz: number, h: number, sag: number, seed: number) => {
    const len = Math.hypot(bx - ax, bz - az);
    const cnt = Math.max(2, Math.floor(len / step));
    for (let i = 0; i <= cnt; i++) {
      const t = i / cnt;
      const s = t * len;
      const u = frac(s / span);
      const y = h - sag * Math.sin(Math.PI * u);
      pushLight(L, ax + (bx - ax) * t, y, az + (bz - az) * t, 0, 2.6, warmColour(n++), hash(seed + i * 1.7));
    }
  };
  // plaza: a lit square round the Tribe Center, at two heights
  const P = CELL * 1.08;
  const corners: [number, number][] = [
    [-P, -P],
    [P, -P],
    [P, P],
    [-P, P],
  ];
  for (let k = 0; k < 4; k++) {
    const [ax, az] = corners[k];
    const [bx, bz] = corners[(k + 1) % 4];
    string(ax, az, bx, bz, 7, 2.2, 10 + k);
  }
  // garlands from the hub roof edge down to the plaza corners and mid-sides
  const R0 = 22;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 4;
    const ex = Math.cos(a) * (k % 2 ? P : P * 1.41);
    const ez = Math.sin(a) * (k % 2 ? P : P * 1.41);
    const sx = Math.cos(a) * R0;
    const sz = Math.sin(a) * R0;
    const cnt = 16;
    for (let i = 0; i <= cnt; i++) {
      const t = i / cnt;
      const y = 31 * (1 - t) + 6 * t - 5 * Math.sin(Math.PI * t);
      pushLight(L, sx + (ex - sx) * t, y, sz + (ez - sz) * t, 0, 2.4, warmColour(n++), hash(40 + k * 17 + i));
    }
  }
  // main avenues (arterials) near the centre: a string on each side, sagging between poles
  if (!d) return;
  for (const road of d.roads) {
    if (road.cls !== 0) continue;
    const p = road.pts;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i];
      const az = p[i + 1];
      const bx = p[i + 2];
      const bz = p[i + 3];
      if (Math.hypot(ax, az) > maxR && Math.hypot(bx, bz) > maxR) continue;
      if (Math.max(Math.abs(ax), Math.abs(az)) < P + 4 && Math.max(Math.abs(bx), Math.abs(bz)) < P + 4) continue;
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.5) continue;
      const nx = -(bz - az) / len;
      const nz = (bx - ax) / len;
      for (const side of [-1, 1]) {
        const o = 9 * side;
        string(ax + nx * o, az + nz * o, bx + nx * o, bz + nz * o, 8, 2.6, road.seed * 13 + i + side);
      }
    }
  }
}

/** the tree: lights on the rings + a gold spiral garland (kind 3 = spins with the rings) + the star (kind 2) */
function buildTreeLights(L: Lights, tier: Tier) {
  const { x, z, y0, h, r, rings } = TREE;
  for (let k = 0; k < rings; k++) {
    const t = k / rings;
    const y = y0 + 4 + t * (h - 10);
    const rr = r * Math.pow(1 - t, 1.08) + 1.2;
    const cnt = Math.max(6, Math.round((tier <= 1 ? 1.1 : 1.6) * rr));
    const dir = k % 2 ? -1 : 1;
    for (let i = 0; i < cnt; i++) {
      const a = (i / cnt) * Math.PI * 2 + k * 0.37;
      const c = i % 5 === 2 ? C.red : i % 3 === 0 ? C.cream : C.gold;
      pushLight(L, x, y, z, 3, 1.5, c, hash(k * 31 + i), a, rr * dir);
    }
  }
  // spiral garland (gold), turning with the even rings
  const turns = 4.2;
  const cnt = tier <= 1 ? 60 : 110;
  for (let i = 0; i < cnt; i++) {
    const t = i / cnt;
    const y = y0 + 3 + t * (h - 9);
    const rr = r * Math.pow(1 - t, 1.08) + 1.8;
    pushLight(L, x, y, z, 3, 1.0, C.gold, hash(900 + i), t * turns * Math.PI * 2, rr);
  }
  // the star
  pushLight(L, x, y0 + h + 4, z, 2, 20, C.gold, 0.5);
}

/** a wreath + gold garland + red bow on every brand's rooftop sign (kind 1: turns with the sign) */
function buildWreaths(L: Lights, rooms: readonly LiveRoom[], blocks: SeasonBlocks) {
  for (const room of rooms) {
    const inf = blocks.info(room.slug);
    if (!inf) continue;
    const w = Math.max(inf.w ?? CELL * 0.56, inf.d ?? CELL * 0.56);
    const sw = w * 1.2; // C-2's sign width (as wide as the building)
    const sh = sw * 0.25;
    const bx = inf.top.x;
    const by = inf.top.y + CELL * 0.03;
    const bz = inf.top.z;
    const seed = hash(room.slug.length * 7.7 + room.slug.charCodeAt(0));
    // gold ribbon draped along the top edge of the sign
    const n = 16;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const u = frac(t * 3);
      const ox = (t - 0.5) * sw;
      const oy = sh + 0.6 - 0.9 * Math.sin(Math.PI * u);
      pushLight(L, bx, by, bz, 1, 0.95, i % 4 === 2 ? C.warm : C.gold, hash(seed * 50 + i), ox, oy);
    }
    // wreath on the sign's left end: a teal (evergreen) ring with gold and red berries
    const R = sh * 0.6;
    const cx = -sw * 0.5 + R * 0.35;
    const cy = sh * 0.62;
    const m = 30;
    for (let i = 0; i < m; i++) {
      const a = (i / m) * Math.PI * 2;
      const rr = R * (i % 2 ? 0.86 : 1.04); // two interleaved rings read as a full wreath
      const c = i % 7 === 2 ? C.red : i % 7 === 5 ? C.gold : C.teal;
      pushLight(L, bx, by, bz, 1, 1.0, c, hash(seed * 90 + i), cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    // the bow
    pushLight(L, bx, by, bz, 1, 1.25, C.red, hash(seed * 7), cx - R * 0.28, cy - R * 1.02);
    pushLight(L, bx, by, bz, 1, 1.25, C.red, hash(seed * 8), cx + R * 0.28, cy - R * 1.02);
    pushLight(L, bx, by, bz, 1, 0.9, C.gold, hash(seed * 9), cx, cy - R);
  }
}

/** the tree's light rings + silhouette as one line list: (angle, y, signed radius) per vertex */
function buildTreeLines(tier: Tier): THREE.BufferGeometry {
  const { y0, h, r, rings } = TREE;
  const pos: number[] = [];
  const col: number[] = [];
  const seg = tier <= 1 ? 40 : 64;
  const add = (a: number, y: number, rr: number, c: THREE.Color, k = 1) => {
    pos.push(a, y, rr);
    col.push(c.r * k, c.g * k, c.b * k);
  };
  for (let k = 0; k < rings; k++) {
    const t = k / rings;
    const y = y0 + 4 + t * (h - 10);
    const rr = (r * Math.pow(1 - t, 1.08) + 1.2) * (k % 2 ? -1 : 1);
    const c = k % 3 === 1 ? C.gold : C.teal;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2;
      const a1 = ((i + 1) / seg) * Math.PI * 2;
      add(a0, y, rr, c, 0.75);
      add(a1, y, rr, c, 0.75);
    }
  }
  // silhouette: slanted cream lines from the base ring to the top (they spin with the even rings)
  const ribs = tier <= 1 ? 6 : 10;
  for (let i = 0; i < ribs; i++) {
    const a = (i / ribs) * Math.PI * 2;
    add(a, y0 + 2, r + 1.4, C.cream, 0.32);
    add(a, y0 + h, 0.4, C.cream, 0.32);
  }
  // the trunk / axis
  add(0, y0, 0.01, C.gold, 0.5);
  add(0, y0 + h + 3, 0.01, C.gold, 0.5);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aCol", new THREE.Float32BufferAttribute(col, 3));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(TREE.x, y0 + h / 2, TREE.z), h);
  return g;
}

/* ---------------------------------------------------------------- mount */
export function mountSeasonWorld(map: SeasonMap, blocks: SeasonBlocks, opts: { rooms: LiveRoom[]; tier: Tier; reducedMotion: boolean }): SeasonWorld {
  let tier = opts.tier;
  let rooms = opts.rooms;
  const root = map.layer("season");
  root.visible = false;
  const time = map.timeUniform;
  const fade = { value: 0 };
  const snowFade = { value: 0 };
  const pxH = { value: map.renderer.domElement.height || 900 };
  const treeU = { value: new THREE.Vector3(TREE.x, TREE.z, opts.reducedMotion ? 0 : 0.16) };
  const focus = map.shared?.uFocus ?? { value: new THREE.Vector3() };
  const viewR = map.shared?.uViewR ?? { value: 1200 };

  // ---- lights (strings + tree lights + star + sign wreaths): one Points draw ----
  const lightMat = new THREE.ShaderMaterial({
    vertexShader: LIGHT_VERT,
    fragmentShader: LIGHT_FRAG,
    uniforms: { uTime: time, uFade: fade, uPxH: pxH, uTree: treeU },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const lightGeo = new THREE.BufferGeometry();
  const lights = new THREE.Points(lightGeo, lightMat);
  lights.name = "season:lights";
  lights.frustumCulled = false;
  lights.renderOrder = 6;
  const buildLights = () => {
    const L: Lights = { pos: [], off: [], col: [] };
    buildStrings(L, map.district, tier);
    buildTreeLights(L, tier);
    buildWreaths(L, rooms, blocks);
    lightGeo.setAttribute("position", new THREE.Float32BufferAttribute(L.pos, 3));
    lightGeo.setAttribute("aOff", new THREE.Float32BufferAttribute(L.off, 4));
    lightGeo.setAttribute("aCol", new THREE.Float32BufferAttribute(L.col, 4));
    lightGeo.setDrawRange(0, L.pos.length / 3);
  };
  buildLights();

  // ---- tree rings: one LineSegments draw ----
  const treeMat = new THREE.ShaderMaterial({
    vertexShader: TREE_VERT,
    fragmentShader: TREE_FRAG,
    uniforms: { uTime: time, uFade: fade, uTree: treeU, uTreeY: { value: TREE.y0 }, uTreeH: { value: TREE.h } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  let treeGeo = buildTreeLines(tier);
  const tree = new THREE.LineSegments(treeGeo, treeMat);
  tree.name = "season:tree";
  tree.frustumCulled = false;
  tree.renderOrder = 5;

  // ---- snow: one Points draw, tiers 2+ ----
  const maxSnow = SNOW_COUNT[4];
  const seeds = new Float32Array(maxSnow * 4);
  for (let i = 0; i < maxSnow; i++) {
    seeds[i * 4] = hash(i * 1.13 + 0.1);
    seeds[i * 4 + 1] = hash(i * 2.71 + 0.2);
    seeds[i * 4 + 2] = hash(i * 3.97 + 0.3);
    seeds[i * 4 + 3] = hash(i * 5.31 + 0.4);
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(maxSnow * 3), 3));
  snowGeo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
  const snowMat = new THREE.ShaderMaterial({
    vertexShader: SNOW_VERT,
    fragmentShader: SNOW_FRAG,
    uniforms: { uTime: time, uFade: snowFade, uPxH: pxH, uFocus: focus, uViewR: viewR, uSnowCol: seasonUniforms.uSnowCol },
    transparent: true,
    depthWrite: false,
  });
  const snow = new THREE.Points(snowGeo, snowMat);
  snow.name = "season:snow";
  snow.frustumCulled = false;
  snow.renderOrder = 7;
  const applyTier = () => {
    const n = opts.reducedMotion ? 0 : SNOW_COUNT[tier];
    snowGeo.setDrawRange(0, n);
    snow.visible = n > 0;
  };
  applyTier();
  root.add(tree, lights, snow);

  // ---- frosty clouds: C-8's cloud material exposes uFrost (0..1); looked up once it exists ----
  let cloudFrost: { value: number } | null = null;
  const frostUniform = () => {
    if (cloudFrost) return cloudFrost;
    const m = map.scene?.getObjectByName("holo:clouds") as THREE.Mesh | undefined;
    const u = (m?.material as THREE.ShaderMaterial | undefined)?.uniforms?.uFrost as { value: number } | undefined;
    cloudFrost = u ?? null;
    return cloudFrost;
  };

  // ---- on / off: one eased fade drives every season uniform ----
  let target = 0;
  let easing = false;
  const offFrame = map.onFrame((dt) => {
    const h = map.renderer.domElement.height;
    if (h && h !== pxH.value) pxH.value = h;
    // C-10 day/night (when present): snow reads brighter by day
    const day = map.shared?.uDayLight?.value.x ?? 0;
    if (seasonUniforms.uSnowDay.value !== day) seasonUniforms.uSnowDay.value = day;
    const inRoom = blocks.focused ? 1 : 0;
    const sTo = target * (1 - inRoom);
    if (!easing && fade.value === target && snowFade.value === sTo) return;
    const k = 1 - Math.exp(-(opts.reducedMotion ? 30 : 3.2) * dt);
    fade.value += (target - fade.value) * k;
    snowFade.value += (sTo - snowFade.value) * k;
    if (Math.abs(target - fade.value) < 0.003) fade.value = target;
    if (Math.abs(sTo - snowFade.value) < 0.003) snowFade.value = sTo;
    seasonUniforms.uSnow.value = fade.value;
    const frost = frostUniform();
    if (frost) frost.value = fade.value;
    easing = fade.value !== target || snowFade.value !== sTo;
    if (fade.value === 0 && target === 0) {
      root.visible = false;
      seasonUniforms.uSnow.value = 0;
    }
    map.requestRender();
  });

  return {
    set(s) {
      target = s === "christmas" ? 1 : 0;
      if (target) root.visible = true;
      easing = true;
      map.requestRender();
    },
    update(next) {
      rooms = next;
      buildLights();
      map.requestRender();
    },
    setTier(t) {
      if (t === tier) return;
      const rebuild = (t <= 1) !== (tier <= 1);
      tier = t;
      applyTier();
      if (rebuild) {
        buildLights();
        treeGeo.dispose();
        treeGeo = buildTreeLines(tier);
        tree.geometry = treeGeo;
      }
      map.requestRender();
    },
    stats: () => ({
      snow: snow.visible ? snowGeo.drawRange.count : 0,
      lights: lightGeo.drawRange.count,
      treeSegs: (treeGeo.getAttribute("position")?.count ?? 0) / 2,
      visible: root.visible,
      fade: fade.value,
    }),
    dispose() {
      offFrame();
      seasonUniforms.uSnow.value = 0;
      if (cloudFrost) cloudFrost.value = 0;
      root.remove(tree, lights, snow);
      for (const g of [lightGeo, treeGeo, snowGeo]) g.dispose();
      for (const m of [lightMat, treeMat, snowMat]) m.dispose();
    },
  };
}

/**
 * C-2 — TRAFFIC: light streaks streaming along the road network, both ways, zero CPU per frame.
 *
 * Every road (arterials, streets, lanes) is resampled at a fixed step into ONE float texture (x, z per texel), so
 * the vertex shader finds a particle's position in O(1): s = mod(phase + dir * speed * uTime, length), texel s/step.
 * Each particle is an instanced quad stretched along the road tangent (short streak, width in screen px).
 * Colours: mostly Active teal, some Outline cream, a few Signs gold; arterials brighter and denser.
 * LOD = instanceCount (particles are shuffled, so any prefix is an even sample of the whole network).
 */
import * as THREE from "three";
import { mulberry32, type District } from "./district";
import { HOLO_COMMON } from "./shaders";
import { CITY_HEX } from "./palette";

export const TRAFFIC_COUNT = [1800, 3200, 7000, 11000, 15000] as const;
const MAX_PARTICLES = 15000;
const STEP = 6; // resample step (m)
const TEX_W = 2048;
/** particles per km of road per class (both directions together) */
const DENSITY = [34, 16, 7];

export type TrafficMesh = { mesh: THREE.Mesh; setTier: (t: number) => void; dispose: () => void };

const VERT = /* glsl */ `
${HOLO_COMMON}
uniform highp sampler2D uRoads;
uniform float uStep;
uniform float uWidthPx;
attribute vec4 aRoad; // start texel, samples, speed (m/s), phase 0..1
attribute vec4 aLook; // dir +-1, colour 0 teal 1 cream 2 gold, class, length factor
varying float vT;
varying float vA;
varying vec3 vCol;
uniform vec3 uTeal;
uniform vec3 uCream;
uniform vec3 uGold;
vec2 roadAt(float i) {
  float fi = floor(i);
  ivec2 c = ivec2(int(mod(fi, ${TEX_W}.0)), int(fi / ${TEX_W}.0));
  return texelFetch(uRoads, c, 0).xy;
}
void main() {
  float n = aRoad.y;
  float L = (n - 1.0) * uStep;
  float s = mod(aRoad.w * L + aLook.x * aRoad.z * uTime, L);
  float fi = s / uStep;
  float i0 = floor(fi);
  vec2 a = roadAt(aRoad.x + i0);
  vec2 b = roadAt(aRoad.x + min(i0 + 1.0, n - 1.0));
  vec2 p = mix(a, b, fi - i0);
  vec2 t = b - a;
  float tl = length(t);
  t = tl > 1e-3 ? t / tl : vec2(1.0, 0.0);
  vec2 nrm = vec2(-t.y, t.x);
  float cls = aLook.z;
  float lane = cls < 0.5 ? 2.2 : cls < 1.5 ? 1.2 : 0.7;
  p += nrm * lane * aLook.x;                       // right-hand traffic: each direction on its own side
  vec3 c = vec3(p.x, 0.9, p.y);
  float prog = holoTileProgress(c.xz);
  c.y -= (1.0 - holoRise(prog)) * uDrop;
  vec4 cc = projectionMatrix * viewMatrix * vec4(c, 1.0);
  float wpp = cc.w * 2.0 / (projectionMatrix[1][1] * uViewportH);
  float len = max(aRoad.z * 0.45 * aLook.w, 9.0 * wpp);
  float wid = max(uWidthPx * wpp, cls < 0.5 ? 1.1 : 0.7);
  vec2 off = t * position.x * len * aLook.x + nrm * position.y * wid;
  vec3 w = c + vec3(off.x, 0.0, off.y);
  vT = position.x + 0.5;                           // 0 tail .. 1 head
  // fade near the road ends (the wrap is invisible) and with the atmosphere
  float ends = smoothstep(0.0, 18.0, s) * smoothstep(0.0, 18.0, L - s);
  float gain = cls < 0.5 ? 1.0 : cls < 1.5 ? 0.75 : 0.5;
  // entry: traffic fades in after the buildings, outwards from the centre
  float rr = clamp(length(c.xz) / (uWorldR * 1.3), 0.0, 1.0);
  float fade = smoothstep(0.42 + 0.4 * rr, 0.56 + 0.4 * rr, uReveal);
  vA = ends * gain * holoAtmos(c) * smoothstep(0.4, 1.0, prog) * fade * (uDayLight.x > 0.001 ? mix(0.04, 1.0, dnNight(c.xz)) : 1.0); // D-1: the light streams start glowing behind the terminator
  vCol = aLook.y < 0.5 ? uTeal : aLook.y < 1.5 ? uCream : uGold;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

const FRAG = /* glsl */ `
uniform float uGain;
varying float vT;
varying float vA;
varying vec3 vCol;
void main() {
  if (vA < 0.004) discard;
  float k = vT * vT * (0.35 + 0.65 * smoothstep(0.75, 1.0, vT)); // bright head, fading tail
  gl_FragColor = vec4(vCol * k * vA * uGain, 1.0);
}
`;

export function createTraffic(d: District, shared: Record<string, THREE.IUniform>, tier: number): TrafficMesh {
  const rnd = mulberry32(29);
  // ---- resample roads into the texture ----
  const roads = d.roads.filter((r) => r.cls < 3);
  const samples: number[] = [];
  const meta: { start: number; n: number; cls: number; len: number }[] = [];
  for (const r of roads) {
    const p = r.pts;
    const start = samples.length / 2;
    let acc = 0;
    samples.push(p[0], p[1]);
    let next = STEP;
    for (let i = 2; i < p.length; i += 2) {
      const ax = p[i - 2];
      const az = p[i - 1];
      const bx = p[i];
      const bz = p[i + 1];
      const L = Math.hypot(bx - ax, bz - az);
      while (acc + L >= next) {
        const f = (next - acc) / (L || 1);
        samples.push(ax + (bx - ax) * f, az + (bz - az) * f);
        next += STEP;
      }
      acc += L;
    }
    const n = samples.length / 2 - start;
    if (n >= 4) meta.push({ start, n, cls: r.cls, len: (n - 1) * STEP });
    else samples.length = start * 2;
  }
  const texels = samples.length / 2;
  const H = Math.max(1, Math.ceil(texels / TEX_W));
  const texData = new Float32Array(TEX_W * H * 4);
  for (let i = 0; i < texels; i++) {
    texData[i * 4] = samples[i * 2];
    texData[i * 4 + 1] = samples[i * 2 + 1];
  }
  const tex = new THREE.DataTexture(texData, TEX_W, H, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;

  // ---- particles ----
  type P = [number, number, number, number, number, number, number, number];
  const parts: P[] = [];
  for (const m of meta) {
    const want = (m.len / 1000) * DENSITY[m.cls];
    let k = Math.floor(want) + (rnd() < want - Math.floor(want) ? 1 : 0);
    while (k-- > 0) {
      const dir = rnd() < 0.5 ? -1 : 1;
      const cr = rnd();
      const col = cr < 0.8 ? 0 : cr < 0.95 ? 1 : 2;
      const speed = (m.cls === 0 ? 22 : m.cls === 1 ? 15 : 10) * (0.7 + rnd() * 0.6);
      parts.push([m.start, m.n, speed, rnd(), dir, col, m.cls, 0.7 + rnd() * 0.6]);
    }
  }
  // shuffle (Fisher-Yates) so every prefix is an even sample
  for (let i = parts.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = parts[i];
    parts[i] = parts[j];
    parts[j] = t;
  }
  const count = Math.min(MAX_PARTICLES, parts.length);
  const aRoad = new Float32Array(count * 4);
  const aLook = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const p = parts[i];
    aRoad.set([p[0], p[1], p[2], p[3]], i * 4);
    aLook.set([p[4], p[5], p[6], p[7]], i * 4);
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute("aRoad", new THREE.InstancedBufferAttribute(aRoad, 4));
  geo.setAttribute("aLook", new THREE.InstancedBufferAttribute(aLook, 4));
  geo.instanceCount = Math.min(count, TRAFFIC_COUNT[tier] ?? TRAFFIC_COUNT[2]);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      uRoads: { value: tex },
      uStep: { value: STEP },
      uWidthPx: { value: 1.6 },
      uGain: { value: 1 },
      uTeal: { value: new THREE.Color(CITY_HEX.active) },
      uCream: { value: new THREE.Color(CITY_HEX.outline) },
      uGold: { value: new THREE.Color(CITY_HEX.signs) },
    },
    vertexShader: VERT,
    fragmentShader: FRAG.replace(/}\s*$/, "  #include <colorspace_fragment>\n}\n"),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "holo-city:traffic";
  mesh.frustumCulled = false;
  mesh.renderOrder = 1.5;
  mesh.userData.collide = false;
  const setTier = (t: number) => {
    geo.instanceCount = Math.min(count, TRAFFIC_COUNT[t] ?? TRAFFIC_COUNT[2]);
    mat.uniforms.uGain.value = t >= 2 ? 0.85 : 1.1;
    mesh.visible = true;
  };
  setTier(tier);
  return {
    mesh,
    setTier,
    dispose: () => {
      geo.dispose();
      mat.dispose();
      tex.dispose();
    },
  };
}

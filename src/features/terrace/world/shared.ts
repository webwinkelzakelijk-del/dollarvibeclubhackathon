import * as THREE from "three";

/** T-9 world: shared types, uniforms and GLSL helpers. 1 unit ≈ 5 m (the mall's scale). */
export type Quality = "low" | "medium" | "high";
export type WeatherKind = "clear" | "cloudy" | "rain" | "storm" | "snow" | "fog";
export const WEATHERS: WeatherKind[] = ["clear", "cloudy", "rain", "storm", "snow", "fog"];

/** terraceDome(rooms) */
export type DomeInfo = { x0: number; z0: number; x1: number; z1: number; cx: number; cz: number; R: number; scaleY: number; baseY: number };

/** one set of uniforms shared by every world material (the time uniform drives all animation) */
export type WorldUniforms = {
  uTime: { value: number };
  /** 0 day .. 1 night */
  uNight: { value: number };
  /** rain wetness 0..1 */
  uWet: { value: number };
  /** snow cover 0..1 */
  uSnow: { value: number };
  /** cloud cover 0..1 (cloud shadows, overcast dimming) */
  uCloud: { value: number };
  /** lightning flash 0..1 */
  uFlash: { value: number };
  /** dome centre x, z, base radius, top height */
  uDome: { value: THREE.Vector4 };
  /** dome on screen in drawing-buffer px: centre x, y, radius x, radius y (weather never covers the stores) */
  uDomeScreen: { value: THREE.Vector4 };
  /** sky colours (zenith, horizon) and the sun direction */
  uZenith: { value: THREE.Color };
  uHorizon: { value: THREE.Color };
  uSunDir: { value: THREE.Vector3 };
  uWind: { value: THREE.Vector2 };
};

export function createUniforms(dome: DomeInfo): WorldUniforms {
  return {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uWet: { value: 0 },
    uSnow: { value: 0 },
    uCloud: { value: 0.2 },
    uFlash: { value: 0 },
    uDome: { value: new THREE.Vector4(dome.cx, dome.cz, dome.R, dome.baseY + dome.R * dome.scaleY) },
    uDomeScreen: { value: new THREE.Vector4(-1e5, -1e5, 1, 1) },
    uZenith: { value: new THREE.Color("#5f93cf") },
    uHorizon: { value: new THREE.Color("#cfe0ee") },
    uSunDir: { value: new THREE.Vector3(-0.45, 0.6, -0.2).normalize() },
    uWind: { value: new THREE.Vector2(0.6, 0.25) },
  };
}

/** GLSL: hash + value noise + fbm */
export const NOISE_GLSL = /* glsl */ `
float w_hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float w_noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = w_hash(i), b = w_hash(i + vec2(1.0, 0.0)), c = w_hash(i + vec2(0.0, 1.0)), d = w_hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float w_fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * w_noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
`;

/** GLSL: 0 inside the dome's screen ellipse, 1 outside (soft edge) */
export const DOME_MASK_GLSL = /* glsl */ `
float w_domeMask() {
  vec2 q = (gl_FragCoord.xy - uDomeScreen.xy) / max(uDomeScreen.zw, vec2(1.0));
  return smoothstep(0.92, 1.08, length(q));
}
`;

const _v = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _size = new THREE.Vector2();
const _c = new THREE.Vector3();
/** project the dome's bounding ellipsoid to the screen (no allocations) */
export function updateDomeScreen(u: WorldUniforms, dome: DomeInfo, camera: THREE.Camera, renderer: THREE.WebGLRenderer) {
  renderer.getDrawingBufferSize(_size);
  const top = dome.baseY + dome.R * dome.scaleY;
  _c.set(dome.cx, (dome.baseY + top) / 2, dome.cz);
  // camera-facing extent: right/up vectors of the camera
  _right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  _up.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
  const proj = (x: number, y: number, z: number) => {
    _v.set(x, y, z).project(camera);
    return _v;
  };
  // inside the dome (store view, fly-in): the whole screen is "dome"
  const cam = (camera as THREE.PerspectiveCamera).isPerspectiveCamera ? camera.position : null;
  if (cam) {
    const dx = cam.x - dome.cx,
      dz = cam.z - dome.cz,
      dy = (cam.y - dome.baseY) / dome.scaleY;
    if (dx * dx + dz * dz + Math.max(0, dy) * dy < dome.R * dome.R * 1.02) {
      u.uDomeScreen.value.set(_size.x / 2, _size.y / 2, _size.x * 4, _size.y * 4);
      return;
    }
  }
  const p0 = proj(_c.x, _c.y, _c.z);
  const cx = p0.x,
    cy = p0.y,
    cz = p0.z;
  const hr = dome.R;
  const hv = Math.max(dome.R, (top - dome.baseY) / 2 + dome.R * 0.5);
  const pr = proj(_c.x + _right.x * hr, _c.y + _right.y * hr, _c.z + _right.z * hr);
  const rx = Math.abs(pr.x - cx);
  const pu = proj(_c.x + _up.x * hv, _c.y + _up.y * hv, _c.z + _up.z * hv);
  const ry = Math.abs(pu.y - cy);
  if (cz > 1 || cz < -1) {
    u.uDomeScreen.value.set(-1e5, -1e5, 1, 1);
    return;
  }
  u.uDomeScreen.value.set(((cx + 1) / 2) * _size.x, ((cy + 1) / 2) * _size.y, rx * 0.5 * _size.x * 1.04, ry * 0.5 * _size.y * 1.04);
}

/** mulberry32 */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

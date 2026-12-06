/**
 * D-1 — "ARCHITECT'S MAQUETTE BY DAY, NEON CITY BY NIGHT": the shared GLSL every map layer uses to decide, per
 * fragment / per building, which of the two looks it shows, plus the day light model (one directional shadow map,
 * ambient + sun, ink lines). Lives in HOLO_COMMON (map shaders, billboards); blocks include it on their own.
 *
 * THE TERMINATOR: one world-space front sweeps across the slab (uTerm). A point is on the NIGHT side when it lies
 * behind the front: since = uTerm.z - dot(xz, uTerm.xy) > 0 (metres since the front passed it). Whole day: the
 * front sits far before the slab (since << 0 everywhere); whole night: far behind it (since >> 0), so the night
 * branch is exactly today's neon look. Buildings flip as a whole (their centre + a per-building jitter), windows
 * switch on with a stagger behind the line, surfaces (ground, roads, traffic) blend over a short soft width.
 *
 * All colours are linear. Uniform values are owned by daynight/index.ts (night defaults in createSharedUniforms).
 */
import * as THREE from "three";

export const DN_GLSL = /* glsl */ `
uniform vec4 uTerm;        // xy sweep direction (unit, xz), z front (m along xy), w soft width (m)
uniform sampler2D uShadowMap; // sun shadow depth (DepthTexture, orthographic: linear 0..1)
uniform mat4 uShadowMat;    // world -> shadow uv (0..1) + depth
uniform vec4 uShadowP;      // x on, y texel (uv), z bias, w strength
uniform sampler2D uAOTex;   // baked ground AO around every footprint (R), all tiers
uniform vec4 uAOP;          // x on, y strength, z map half size (m), w -
const vec3 DN_INK = vec3(0.0052, 0.0075, 0.0123); // Canvas #10151D

/** metres since the terminator passed xz (> 0 = night side) */
float dnSince(vec2 xz) { return uTerm.z - dot(xz, uTerm.xy); }
/** soft 0..1 night for surfaces */
float dnNight(vec2 xz) { return smoothstep(-uTerm.w, uTerm.w, dnSince(xz)); }
/** a building flips as a whole: its centre + a jitter (seed 0..1), so the city turns building by building */
float dnSinceB(vec2 xz, float seed) { return dnSince(xz) - (seed - 0.5) * 90.0; }
float dnNightB(vec2 xz, float seed) { return step(0.0, dnSinceB(xz, seed)); }
/** the flip flash: strongest right at the front, both directions (dusk and the reversed dawn) */
float dnFlash(float since) { return exp(-abs(since) / 28.0); }
/** the glowing terminator line on the ground (+ a faint wash on its night side) */
float dnLine(vec2 xz) {
  float s = dnSince(xz);
  return exp(-abs(s) / 5.0) + exp(-abs(s) / 60.0) * 0.18 * step(0.0, s);
}

/** soft sun shadow: 1 lit, 0 shadow. Off (tiers 0-1, night) = 1 */
float dnShadow(vec3 wp, vec3 n) {
  if (uShadowP.x < 0.5) return 1.0;
  vec4 sc = uShadowMat * vec4(wp + n * 0.8, 1.0);
  vec2 uv = sc.xy;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 1.0;
  float z = sc.z - uShadowP.z;
  float t = uShadowP.y * 1.6;
  float s = 0.0;
  s += step(z, texture2D(uShadowMap, uv).r);
  s += step(z, texture2D(uShadowMap, uv + vec2(-0.94, -0.34) * t).r);
  s += step(z, texture2D(uShadowMap, uv + vec2(0.95, -0.29) * t).r);
  s += step(z, texture2D(uShadowMap, uv + vec2(-0.09, -0.93) * t).r);
  s += step(z, texture2D(uShadowMap, uv + vec2(0.34, 0.94) * t).r);
  s += step(z, texture2D(uShadowMap, uv + vec2(-0.82, 0.54) * t).r);
  s += step(z, texture2D(uShadowMap, uv + vec2(0.74, 0.62) * t).r);
  s += step(z, texture2D(uShadowMap, uv + vec2(-0.38, 0.12) * t * 2.0).r);
  s += step(z, texture2D(uShadowMap, uv + vec2(0.45, -0.2) * t * 2.0).r);
  return mix(1.0, s / 9.0, uShadowP.w);
}
/** baked ground AO (1 open .. 0 against a wall) */
float dnAO(vec2 xz) {
  if (uAOP.x < 0.5) return 1.0;
  float a = texture2D(uAOTex, xz / (2.0 * uAOP.z) + 0.5).r;
  return 1.0 - a * uAOP.y;
}
/** day light: soft sky ambient (more on up faces) + sun lambert under the shadow */
vec3 dnLit(vec3 albedo, vec3 n, float sh) {
  float l = max(dot(n, uSunDir), 0.0);
  return albedo * (uAmbCol * (0.74 + 0.26 * n.y) + uSunCol * l * sh);
}
`;

/** stand-in when a host has no map (dev harnesses): whole night, no shadow */
export const DN_GLSL_FALLBACK = /* glsl */ `
const vec3 DN_INK = vec3(0.0052, 0.0075, 0.0123);
float dnSince(vec2 xz) { return 1e6; }
float dnNight(vec2 xz) { return 1.0; }
float dnSinceB(vec2 xz, float seed) { return 1e6; }
float dnNightB(vec2 xz, float seed) { return 1.0; }
float dnFlash(float since) { return 0.0; }
float dnLine(vec2 xz) { return 0.0; }
float dnShadow(vec3 wp, vec3 n) { return 1.0; }
float dnAO(vec2 xz) { return 1.0; }
vec3 dnLit(vec3 albedo, vec3 n, float sh) { return albedo; }
`;

/** far beyond the slab: whole night (+ every window on) */
export const SWEEP_NIGHT = 1e6;

export type DnUniforms = {
  uTerm: THREE.IUniform<THREE.Vector4>;
  uShadowMap: THREE.IUniform<THREE.Texture | null>;
  uShadowMat: THREE.IUniform<THREE.Matrix4>;
  uShadowP: THREE.IUniform<THREE.Vector4>;
  uAOTex: THREE.IUniform<THREE.Texture | null>;
  uAOP: THREE.IUniform<THREE.Vector4>;
};

/** night defaults (= today's look) for the shared block */
export function createDnUniforms(): DnUniforms {
  return {
    uTerm: { value: new THREE.Vector4(-1, 0, SWEEP_NIGHT, 40) },
    uShadowMap: { value: null },
    uShadowMat: { value: new THREE.Matrix4() },
    uShadowP: { value: new THREE.Vector4(0, 1 / 2048, 0.002, 0.62) },
    uAOTex: { value: null },
    uAOP: { value: new THREE.Vector4(0, 0.5, 2400, 0) },
  };
}

const DN_KEYS = ["uDayLight", "uSunDir", "uSunCol", "uAmbCol", "uDayBody", "uDayGround", "uTerm", "uShadowMap", "uShadowMat", "uShadowP", "uAOTex", "uAOP"] as const;

/**
 * The day/night uniforms for a material that does not spread the whole shared block (blocks): the map's own
 * objects when there is a map, else night defaults (harnesses).
 */
export function dnUniformsFrom(shared: Record<string, THREE.IUniform> | undefined | null): Record<string, THREE.IUniform> {
  const fb: Record<string, THREE.IUniform> = {
    ...createDnUniforms(),
    uDayLight: { value: new THREE.Vector4(0, 0, 1, 1) },
    uSunDir: { value: new THREE.Vector3(-0.55, 0.7, -0.45).normalize() },
    uSunCol: { value: new THREE.Color(1, 1, 1) },
    uAmbCol: { value: new THREE.Color(0.3, 0.3, 0.3) },
    uDayBody: { value: new THREE.Color(0.9, 0.9, 0.9) },
    uDayGround: { value: new THREE.Color(0.9, 0.9, 0.9) },
  };
  const out: Record<string, THREE.IUniform> = {};
  for (const k of DN_KEYS) out[k] = shared?.[k] ?? fb[k];
  return out;
}

/** the uniform declarations blocks need next to DN_GLSL (HOLO_COMMON declares them for the map shaders) */
export const DN_LIGHT_DECL = /* glsl */ `
uniform vec4 uDayLight;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uAmbCol;
uniform vec3 uDayBody;
uniform vec3 uDayGround;
`;

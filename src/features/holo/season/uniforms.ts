/**
 * F-2 SEASONS — the ONE uniform set the city + brand-block shaders read (module singleton: one season per page).
 * `uSnow` 0 = no seasonal trace (the GLSL early-outs), 1 = full snow caps. The season world layer eases it.
 *
 * Shaders: include SEASON_GLSL after their uniforms, spread `seasonUniforms` into the material's uniforms and
 * finish with `gl_FragColor = seasonSnowCap(gl_FragColor, cap, lip, p, fogA, fogCol);`.
 */
import * as THREE from "three";

export const seasonUniforms = {
  uSnow: { value: 0 },
  uSnowCol: { value: new THREE.Color(0xf4f1e9) },
  /** 0 night .. 1 day (follows C-10's uDayLight.x when the day/night layer is there): brighter snow under the sun */
  uSnowDay: { value: 0 },
};

export const SEASON_GLSL = /* glsl */ `
uniform float uSnow;
uniform vec3 uSnowCol;
uniform float uSnowDay;
/** F-2 snow cap: roofs (cap 0..1) + a soft lip under the roof line (lip 0..1) turn to quiet cream snow.
 *  Kept under the bloom threshold (no white blow-out); never darkens a lit (day) roof. */
float seasonHash(vec2 q) { return fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453); }
/** smooth value noise (drifts), no visible cells */
float seasonNoise(vec2 q) {
  vec2 i = floor(q);
  vec2 f = fract(q);
  f = f * f * (3.0 - 2.0 * f);
  float a = seasonHash(i);
  float b = seasonHash(i + vec2(1.0, 0.0));
  float c = seasonHash(i + vec2(0.0, 1.0));
  float d = seasonHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
vec4 seasonSnowCap(vec4 c, float cap, float lip, vec3 p, float fogA, vec3 fogCol) {
  if (uSnow < 0.001) return c;
  // soft drifts: thin cover with a few denser patches, a brighter crust along the roof edge (lip)
  float n = seasonNoise(p.xz * 0.09) * 0.65 + seasonNoise(p.xz * 0.31) * 0.35;
  float cover = clamp(cap * (0.42 + 0.4 * smoothstep(0.3, 0.75, n)) + lip * 0.7, 0.0, 1.0) * uSnow;
  vec3 snow = max(c.rgb * mix(1.04, 1.22, uSnowDay), uSnowCol * (mix(0.05, 0.4, uSnowDay) + 0.03 * n + lip * 0.05));
  snow = mix(fogCol, snow, fogA);
  return vec4(mix(c.rgb, snow, cover), c.a);
}
`;

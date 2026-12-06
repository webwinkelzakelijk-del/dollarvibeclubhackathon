/**
 * C-8 — the cloud layer: ONE fullscreen triangle that raymarches a horizontal slab of cloud (base..top altitude).
 *   - everything in the city is below the slab, so no depth texture is needed: the clouds are always in front of
 *     what they cover, and a ray that misses the slab is discarded at once (below the layer: every ray goes down)
 *   - density = coverage (two drifting noise fields, see glsl.ts) shaped into domes (tall where coverage is high),
 *     edges eroded by a detail field (tiers 3+)
 *   - near-camera fade: the clouds dissolve around the eye, so flying through the layer is a misty pass, not a wall
 *   - light: tops lit (Shadows), bellies dark (Canvas) with a faint teal underglow from the city, Outline rims on the
 *     sides that face the upper-left light; premultiplied alpha, capped well below the bloom blow-out range
 * Tiers 0-2 path: own code (slab raymarch + coverage/height-gradient domes).
 * Tier 3-4 path (CLOUD_HQ): the density shaping, detail erosion, phase function, multiple-scattering approximation,
 * powder term and energy-conserving integration are adapted from the "threejs-volumetric-clouds" skill
 * (weather-volume-clouds example) of https://github.com/scottstts/Threejs-Awesome-Graphics-Agent-Skills
 *   MIT License, Copyright (c) 2026 Scott Sun; example source/assets MIT, Copyright (c) 2025 Su.
 *   (full notice in LICENSES.md) - itself citing Skybolt (coverage remap), Frostbite 2016 (integration) and
 *   Wrenninge et al. "Oz" (multiple scattering octaves).
 * Not taken over: spherical shells, atmosphere LUTs, shadow cascades, temporal reprojection (they need extra render
 * targets and continuous frames; we render on demand in one draw call).
 */
import { CLOUD_FIELD_GLSL } from "./glsl";

export const CLOUD_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  // view-space ray through this clip-space corner (symmetric perspective), rotated to world space
  vec3 v = vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.0);
  vDir = transpose(mat3(viewMatrix)) * v;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export function cloudFrag(holoCommon: string) {
  return /* glsl */ `
${holoCommon}
${CLOUD_FIELD_GLSL}
uniform vec3 uDark;
uniform vec3 uMid;
uniform vec3 uRim;
uniform vec3 uUnder;
uniform vec3 uSun;
/** x: extinction per m, y: near-fade distance (m), z: opacity, w: mist veil around the eye 0..1 */
uniform vec4 uCloudLook;
varying vec3 vDir;

float remapC(float x, float a, float b) { return clamp((x - a) / (b - a), 0.0, 1.0); }

#if CLOUD_HQ
// ---- adapted from weather-volume-clouds (MIT, see header) ----
/** semi-circle transform: rounds the clouds toward the top (flat-ish bases) */
float shapeAltering(float hf, float bias) {
  float x = clamp(pow(hf, bias) * 2.0 - 1.0, -1.0, 1.0);
  return 1.0 - x * x;
}
/** Henyey-Greenstein, scaled by 4 pi (isotropic = 1) */
float phaseHG(float g, float c) {
  float g2 = g * g;
  return (1.0 - g2) / max(1e-5, pow(1.0 + g2 - 2.0 * g * c, 1.5));
}
float phase(float c, float att) { return mix(phaseHG(0.7 * att, c), phaseHG(-0.25 * att, c), 0.55); }
/** multiple scattering approximation: 3 octaves, each with halved extinction / contribution / anisotropy */
float multiScatter(float od, float c) {
  float s = 0.0;
  float a = 1.0;
  for (int i = 0; i < 3; i++) {
    s += a * exp(-od * a) * phase(c, a);
    a *= 0.5;
  }
  return s;
}
#endif

float cloudDensity(vec3 p, out float hn, out float top) {
  float c = holoCloudCov(p.xz);
  hn = (p.y - uCloudBox.x) / (uCloudBox.y - uCloudBox.x);
#if CLOUD_HQ
  top = 1.0;
  if (hn <= 0.0 || hn >= 1.0) return 0.0;
  // weather -> density: coverage remap against a height-dependent factor (taller where coverage is higher)
  float cover = (1.0 - uCloud.y) * 0.74;
  float factor = 1.0 - cover * shapeAltering(hn, 0.42);
  float w = 0.16;
  float d = remapC(mix(clamp(c, 0.0, 1.0), 1.0, w), factor, factor + w);
  if (d <= 0.0) return 0.0;
  // detail erodes the masses: fluffy at the top, whippy at the bottom
  float det = texture2D(uCloudTex, p.xz * uCloud.x * 8.7 + vec2(hn * 0.21, 0.0) + uTime * uCloudWind.zw * uCloud.x * 1.7).b;
  float m = mix(pow(det, 6.0), 1.0 - det, remapC(hn, 0.2, 0.4));
  d = remapC(d * 2.0, m * 0.5, 1.0);
  // density profile: denser toward the base
  return d * (1.15 - 0.45 * hn);
#else
  // dome height grows with the coverage above the threshold
  top = clamp((c - uCloud.y) * 2.4, 0.0, 1.0);
  float d = smoothstep(0.0, 0.18, hn) * smoothstep(0.0, 0.32, top - hn);
#if CLOUD_DETAIL
  float det = texture2D(uCloudTex, p.xz * uCloud.x * 8.7 + uTime * uCloudWind.zw * uCloud.x * 1.7).b;
  d = clamp(d - (1.0 - d) * det * 0.9, 0.0, 1.0);
#endif
  return d;
#endif
}

void main() {
  vec3 ro = cameraPosition;
  vec3 rd = normalize(vDir);
  if (abs(rd.y) < 1e-4) discard;
  float ta = (uCloudBox.x - ro.y) / rd.y;
  float tb = (uCloudBox.y - ro.y) / rd.y;
  float t0 = max(min(ta, tb), 0.0);
  float t1 = min(max(ta, tb), t0 + 2600.0);
  if (uCloudLook.w > 0.001) {
    // the mist veil lives around the eye, also just above / below the layer
    t1 = max(t1 > t0 ? t1 : 0.0, 700.0);
    t0 = 0.0;
  }
  if (t1 <= t0) discard;

  float dt = (t1 - t0) / float(CLOUD_STEPS);
  // interleaved gradient noise: a static per-pixel start offset (no banding)
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float t = t0 + dt * jit;
  float T = 1.0;
  vec3 acc = vec3(0.0);
  float side = -1.0;
  vec2 L = normalize(vec2(-0.55, -0.45));
  for (int i = 0; i < CLOUD_STEPS; i++) {
    vec3 p = ro + rd * t;
    float hn, top;
    float d = cloudDensity(p, hn, top);
    // dissolve near the eye (soft fly-through) ...
    d *= smoothstep(uCloudLook.y * 0.15, uCloudLook.y, t);
    // ... and, while the eye is inside the layer, a thin veil of mist around it (the misty pass)
    if (uCloudLook.w > 0.001) {
      float w = texture2D(uCloudTex, p.xz * uCloud.x * 6.0 + vec2(p.y * 0.0011, 0.0) + uTime * uCloudWind.xy * uCloud.x * 2.0).b;
      d = max(d, uCloudLook.w * (0.12 + 0.75 * w * w) * (1.0 - smoothstep(80.0, 750.0, t)));
    }
#if CLOUD_HQ
    if (d > 0.002) {
      // short march toward the light (Beer-Lambert optical depth), steps grow x2
      vec3 Ld = normalize(vec3(-0.55, 0.7, -0.45));
      float od = 0.0;
      float ls = 36.0;
      vec3 lp = p;
      for (int j = 0; j < CLOUD_LIGHT_STEPS; j++) {
        lp += Ld * ls;
        float lh, lt;
        od += cloudDensity(lp, lh, lt) * ls;
        ls *= 2.0;
      }
      od *= uCloudLook.x * 1.6;
      float ext = max(d * uCloudLook.x, 1e-7);
      float hf = clamp(hn, 0.0, 1.0);
      vec3 sun = uSun * multiScatter(od, dot(rd, Ld));
      // powder: darker edges where little light has scattered in yet
      sun *= 1.0 - 0.75 * exp(-ext * 260.0);
      vec3 amb = mix(uDark, uMid * 0.55, hf) + uUnder * (1.0 - hf) * (1.0 - smoothstep(400.0, 2200.0, length(p.xz)));
      vec3 radiance = sun + amb;
      // energy-conserving integration over the step (scattering ~ extinction)
      float tr = exp(-ext * dt);
      acc += T * (radiance - radiance * tr);
      T *= tr;
      if (T < 0.03) break;
    }
#else
    if (d > 0.002) {
      if (side < 0.0) {
        // once per pixel, at the first hit: does the coverage fall off toward the light? -> lit side
        float g = holoCloudCov(p.xz + L * 70.0) - holoCloudCov(p.xz);
        side = clamp(0.5 - g * 6.0, 0.0, 1.0);
      }
      float h = clamp(hn / max(top, 0.05), 0.0, 1.0);
      float surf = 1.0 - smoothstep(0.0, 0.3, top - hn); // close to the dome surface
      vec3 c = mix(uDark, uMid, 0.25 + 0.75 * h * (0.55 + 0.45 * side));
      c += uRim * surf * side * (1.0 - d) * 0.9;
      // city light from below on the bellies, stronger over the centre
      c += uUnder * (1.0 - h) * (1.0 - smoothstep(400.0, 2200.0, length(p.xz)));
      float a = 1.0 - exp(-d * uCloudLook.x * dt);
      acc += T * a * c;
      T *= 1.0 - a;
      if (T < 0.03) break;
    }
#endif
    t += dt;
  }
  float alpha = 1.0 - T;
  if (alpha < 0.004) discard;
  // fade into the void with the map's vignette (around the focus)
  float r = length(ro.xz + rd.xz * t0 - uFocus.xz) / max(uViewR * 1.35, 1.0);
  float vig = 1.0 - smoothstep(0.45, 1.25, r);
  float k = uCloudLook.z * mix(0.35, 1.0, vig);
  gl_FragColor = vec4(min(acc, vec3(0.6)) * k, alpha * k);
  #include <colorspace_fragment>
}
`;
}

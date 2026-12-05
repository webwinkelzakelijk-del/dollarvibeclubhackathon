import * as THREE from "three";
import { NOISE_GLSL, type WorldUniforms } from "./shared";

/**
 * The world's one lit material family (MeshStandardMaterial + injected GLSL), shared time uniform:
 *  - procedural windows from world position (aWin = seed, lit fraction, floor height, style), lit at night
 *  - style 5 = self-lit strip (LED crowns, bridge lights), -1 = no windows (ground, trees)
 *  - wet (darker, glossy), snow on up-facing faces, drifting cloud shadows, lightning flash, fake base AO
 */
export function worldMaterial(u: WorldUniforms, o: { windows: boolean; cloudShadows: boolean; roughness?: number; metalness?: number; name: string }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: o.roughness ?? 0.86, metalness: o.metalness ?? 0.04 });
  m.name = o.name;
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = u.uTime;
    s.uniforms.uNight = u.uNight;
    s.uniforms.uWet = u.uWet;
    s.uniforms.uSnow = u.uSnow;
    s.uniforms.uCloud = u.uCloud;
    s.uniforms.uFlash = u.uFlash;
    s.uniforms.uWind = u.uWind;
    s.vertexShader = s.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
${o.windows ? "attribute vec4 aWin;" : ""}
varying vec4 vWin; varying vec3 vWPos; varying vec3 vWNrm;`,
      )
      .replace(
        "#include <fog_vertex>",
        `#include <fog_vertex>
vec4 w_wp = vec4(transformed, 1.0);
vec3 w_n = objectNormal;
#ifdef USE_INSTANCING
  w_wp = instanceMatrix * w_wp;
  w_n = mat3(instanceMatrix) * w_n;
#endif
w_wp = modelMatrix * w_wp;
vWPos = w_wp.xyz;
vWNrm = normalize(mat3(modelMatrix) * w_n);
vWin = ${o.windows ? "aWin" : "vec4(0.0, 0.0, 1.0, -1.0)"};`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uTime; uniform float uNight; uniform float uWet; uniform float uSnow; uniform float uCloud; uniform float uFlash; uniform vec2 uWind;
varying vec4 vWin; varying vec3 vWPos; varying vec3 vWNrm;
${NOISE_GLSL}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float w_wall = 1.0 - step(0.55, abs(vWNrm.y));
float w_up = step(0.55, vWNrm.y);
float w_win = 0.0;
float w_lit = 0.0;
vec3 w_self = vec3(0.0);
if (vWin.w > 4.5) {
  w_self = diffuseColor.rgb;
} else if (vWin.w >= 0.0 && w_wall > 0.5) {
  vec2 wuv = vec2(abs(vWNrm.x) > 0.5 ? vWPos.z : vWPos.x, vWPos.y + 0.3);
  vec2 cs = vec2(vWin.z * 0.78, vWin.z);
  vec2 g = wuv / cs;
  vec2 cell = floor(g);
  vec2 f = fract(g);
  float st = vWin.w;
  vec2 lo = st < 0.5 ? vec2(0.22, 0.3) : st < 1.5 ? vec2(0.05, 0.1) : vec2(0.0, 0.32);
  vec2 hi = st < 0.5 ? vec2(0.78, 0.86) : st < 1.5 ? vec2(0.95, 0.95) : vec2(1.0, 0.82);
  float mm = step(lo.x, f.x) * step(f.x, hi.x) * step(lo.y, f.y) * step(f.y, hi.y);
  float fw = max(fwidth(g.x), fwidth(g.y));
  mm = mix(mm, (hi.x - lo.x) * (hi.y - lo.y), smoothstep(0.3, 0.7, fw));
  w_win = mm;
  float h = w_hash(cell + vWin.x * 31.7);
  w_lit = mix(step(h, vWin.y), vWin.y, smoothstep(0.3, 0.7, fw)) * w_win;
  vec3 glass = st > 0.5 && st < 1.5 ? vec3(0.2, 0.3, 0.38) : vec3(0.13, 0.17, 0.22);
  diffuseColor.rgb = mix(diffuseColor.rgb, glass, w_win * 0.92);
}
// fake ambient occlusion at the foot of walls
diffuseColor.rgb *= mix(1.0, mix(0.62, 1.0, smoothstep(-0.3, 2.2, vWPos.y)), w_wall);
// rain: darker, glossier ground and roofs
diffuseColor.rgb *= 1.0 - uWet * (0.18 + 0.22 * w_up);
// snow settles on up-facing faces
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.93, 0.97), uSnow * w_up * (0.55 + 0.4 * w_noise(vWPos.xz * 1.7)));
${
  o.cloudShadows
    ? `// drifting cloud shadows (day)
{
  float cs = smoothstep(0.42, 0.72, w_fbm(vWPos.xz * 0.016 + uTime * uWind * 0.012));
  diffuseColor.rgb *= 1.0 - (0.15 + 0.3 * uCloud) * cs * (1.0 - uNight) * step(0.05, uCloud);
}`
    : ""
}`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.14, w_win);
roughnessFactor = mix(roughnessFactor, 0.2, uWet * (1.0 - w_wall) * (1.0 - uSnow));`,
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
metalnessFactor = mix(metalnessFactor, 0.55, w_win * (1.0 - uNight));`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
{
  vec3 warm = mix(vec3(1.0, 0.66, 0.36), vec3(0.72, 0.84, 1.0), step(0.78, fract(vWin.x * 7.31)));
  totalEmissiveRadiance += warm * w_lit * uNight * 0.75;
  totalEmissiveRadiance += w_self * (0.12 + 0.9 * uNight);
  totalEmissiveRadiance += diffuseColor.rgb * uFlash * 0.55;
}`,
      );
  };
  m.customProgramCacheKey = () => `vt-world-${o.windows ? 1 : 0}${o.cloudShadows ? 1 : 0}`;
  return m;
}

/** the bay / sea: animated normals (shared time uniform), sky-tinted fresnel, rain ripples */
export function waterMaterial(u: WorldUniforms, low: boolean) {
  const m = new THREE.MeshStandardMaterial({ color: "#1d5d78", roughness: 0.24, metalness: 0.0, envMapIntensity: 0.4 });
  m.name = "vt-world-water";
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = u.uTime;
    s.uniforms.uNight = u.uNight;
    s.uniforms.uWet = u.uWet;
    s.uniforms.uHorizon = u.uHorizon;
    s.uniforms.uFlash = u.uFlash;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWPos;")
      .replace("#include <fog_vertex>", "#include <fog_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uTime; uniform float uNight; uniform float uWet; uniform vec3 uHorizon; uniform float uFlash;
varying vec3 vWPos;
${NOISE_GLSL}
float w_wave(vec2 p) { return ${low ? "w_noise(p)" : "w_noise(p) * 0.7 + w_noise(p * 2.3 + 3.1) * 0.3"}; }`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
{
  vec2 p = vWPos.xz * 0.45;
  vec2 drift = vec2(uTime * 0.07, uTime * 0.045);
  float e = 0.12;
  float h0 = w_wave(p + drift);
  float hx = w_wave(p + vec2(e, 0.0) + drift);
  float hz = w_wave(p + vec2(0.0, e) + drift);
  float amp = 0.16 + 0.3 * uWet;
  vec3 wn = normalize(vec3(-(hx - h0) / e * amp, 1.0, -(hz - h0) / e * amp));
  // rain rings
  if (uWet > 0.01) {
    vec2 q = vWPos.xz * 1.6;
    vec2 c = floor(q);
    float ph = fract(uTime * 0.9 + w_hash(c) * 7.0);
    float d = length(fract(q) - 0.5 - (vec2(w_hash(c + 3.1), w_hash(c + 5.7)) - 0.5) * 0.5);
    float ring = sin((d - ph * 0.5) * 60.0) * smoothstep(0.5 * ph + 0.06, 0.5 * ph, d) * (1.0 - ph);
    wn = normalize(wn + vec3(ring * 0.25 * uWet, 0.0, ring * 0.25 * uWet));
  }
  normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
{
  vec3 vd = normalize(vViewPosition);
  float fres = pow(1.0 - abs(dot(normal, -vd)), 3.0);
  totalEmissiveRadiance += uHorizon * (0.06 + 0.32 * fres) * (1.0 - 0.75 * uNight);
  totalEmissiveRadiance += vec3(0.5, 0.55, 0.7) * uFlash * 0.4;
}`,
      );
  };
  m.customProgramCacheKey = () => `vt-world-water-${low ? 1 : 0}`;
  return m;
}

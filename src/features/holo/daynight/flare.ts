/**
 * C-10 — SUN FLARE + GOD RAYS + GRADE: one fullscreen post pass (tiers 2+, after the bloom, before the kinetic pass).
 * Our own shader (no copied code); same principle as three's Lensflare addon (MIT): the visibility of the light is
 * read in the VERTEX shader from a small kernel of taps, so the per-pixel cost is only the flare shapes.
 *
 * Occlusion: the scene depth at 3x3 taps around the sun is turned back into world positions; anything standing
 * above the slab (filler buildings, brand towers, screens) hides the sun, the flat ground does not (the sun hangs in
 * the haze beyond the city). Clouds (C-8 field) hide it too when the camera is above the cloud base.
 *
 * Look: a soft gold halo + cream core, an anamorphic streak, a faint ring, and chamfered octagon ghosts (the HOLO
 * chamfer) along the line through the screen centre, in Signs gold / Outline cream. Everything added is capped
 * (no white blow-out). God rays (tier 3-4): a short radial march toward the sun over the same occlusion test, so
 * buildings and cloud gaps cut light shafts into the haze. Night: a moon disc instead (no ghosts).
 */
import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { HOLO_COMMON } from "../map/shaders";
import { CLOUD_FIELD_GLSL } from "../clouds/glsl";

const VERT = /* glsl */ `
${HOLO_COMMON}
${CLOUD_FIELD_GLSL}
uniform sampler2D tDepth;
uniform float uHasDepth;
uniform mat4 uInvProj;
uniform mat4 uCamWorld;
uniform vec3 uCamPos;
uniform vec2 uSun;
uniform vec2 uMoon;
uniform vec2 uTap;
uniform vec4 uFlare;   // x sun strength, y moon, z rays, w aspect
varying vec2 vUv;
varying float vVis;
varying float vMoonVis;

// the sun / moon hang in the haze just above the city roofs (fillers stay below ~21 m): only what rises above that
// line in front of it (brand towers, the hub, tall screens) hides it; off-screen taps are unknown = clear
float occAt(vec2 ndc) {
  if (abs(ndc.x) > 0.995 || abs(ndc.y) > 0.995) return 0.0;
  float z = texture2D(tDepth, ndc * 0.5 + 0.5).x;
  if (z >= 0.99999) return 0.0;
  vec4 vp = uInvProj * vec4(ndc, z * 2.0 - 1.0, 1.0);
  vp /= vp.w;
  vec3 wp = (uCamWorld * vp).xyz;
  return smoothstep(22.0, 24.0, wp.y);
}
float visAt(vec2 c) {
  if (uHasDepth < 0.5) return 1.0;
  float o = 0.0;
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) o += occAt(c + vec2(float(i), float(j)) * uTap);
  float v = 1.0 - o / 9.0;
  // clouds between the eye and the sun (only when the camera is above the cloud base)
  if (uCloud.z > 0.001 && uCamPos.y > uCloud.w) {
    vec4 fp = uInvProj * vec4(c, 1.0, 1.0);
    vec3 rd = normalize(mat3(uCamWorld) * (fp.xyz / fp.w));
    if (rd.y < -0.01) {
      float t = (uCloud.w - uCamPos.y) / rd.y;
      vec3 p = uCamPos + rd * t;
      v *= 1.0 - 0.92 * smoothstep(uCloud.y - 0.05, uCloud.y + 0.25, holoCloudCov(p.xz));
    }
  }
  // fade as the source leaves the frame (a sun just above the top edge still glares)
  float off = max(abs(c.x), abs(c.y));
  return v * (1.0 - smoothstep(1.02, 1.5, off));
}
void main() {
  vUv = uv;
  vVis = uFlare.x > 0.001 ? visAt(uSun) : 0.0;
  vMoonVis = uFlare.y > 0.001 ? visAt(uMoon) : 0.0;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAG = /* glsl */ `
${HOLO_COMMON}
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform float uHasDepth;
uniform mat4 uInvProj;
uniform mat4 uCamWorld;
uniform vec2 uSun;
uniform vec2 uMoon;
uniform vec4 uFlare;   // x sun strength, y moon, z rays, w aspect
uniform vec3 uGold;
uniform vec3 uCream;
uniform vec3 uGrade;
uniform float uExposure;
uniform float uDusk;
uniform vec4 uHaze;    // rgb sun haze colour, a strength (aerial perspective toward the sun)
uniform float uHazeD;  // haze distance scale (m)
varying vec2 vUv;
varying float vVis;
varying float vMoonVis;

float octa(vec2 q) { q = abs(q); return max(max(q.x, q.y), (q.x + q.y) * 0.7071); }

#ifdef RAYS
float occR(vec2 ndc) {
  vec2 uv = clamp(ndc * 0.5 + 0.5, vec2(0.002), vec2(0.998));
  float z = texture2D(tDepth, uv).x;
  if (z >= 0.99999) return 0.0;
  vec4 vp = uInvProj * vec4(ndc, z * 2.0 - 1.0, 1.0);
  return step(1.6, (uCamWorld * vec4(vp.xyz / vp.w, 1.0)).y);
}
#endif

void main() {
  vec3 col = texture2D(tDiffuse, vUv).rgb * uGrade * uExposure;
  vec2 p = vUv * 2.0 - 1.0;
  vec2 asp = vec2(uFlare.w, 1.0);
  vec3 add = vec3(0.0);
  // sun haze: far pixels toward the sun fill with warm light (depth -> distance), never brighter than the haze colour
  if (uHaze.a > 0.001 && uHasDepth > 0.5) {
    float z = texture2D(tDepth, vUv).x;
    float dist = 1e6;
    if (z < 0.99999) {
      vec4 vp = uInvProj * vec4(p, z * 2.0 - 1.0, 1.0);
      dist = length(vp.xyz / vp.w);
    }
    float dq = dist / uHazeD;
    float fogAmt = 1.0 - exp(-dq * dq); // clear near the camera, haze toward the horizon
    // distances in units of the SHORT screen side (a portrait phone keeps the haze in its corner)
    float rs = length((p - uSun) * asp / min(uFlare.w, 1.0));
    float phase = exp(-rs * 1.5) * 0.75 + 0.25 * exp(-rs * 0.5);
    col = mix(col, uHaze.rgb, clamp(uHaze.a * fogAmt * phase, 0.0, 0.85));
  }
  float k = uFlare.x * vVis;
  if (k > 0.002) {
    vec2 d = (p - uSun) * asp;
    float r = length(d);
    vec3 warm = mix(uCream, uGold, 0.45 + 0.4 * uDusk);
    // core + halo
    add += mix(uCream, warm, 0.25) * (1.0 - smoothstep(0.024, 0.034, r)) * 0.85;
    add += warm * (exp(-r * 12.0) * 0.6 + exp(-r * 3.2) * 0.16 + exp(-r * 1.1) * 0.04);
    // anamorphic streak through the sun
    add += warm * exp(-abs(p.y - uSun.y) * 110.0) * exp(-abs(d.x) * 2.4) * 0.2;
    // faint ring
    add += uGold * (1.0 - smoothstep(0.0, 0.02, abs(r - 0.36))) * 0.035;
    // ghosts on the line sun -> centre -> beyond (chamfered octagons, soft edges)
    vec2 ax = -uSun;
    for (int i = 0; i < 6; i++) {
      float fi = float(i);
      float t = i == 0 ? 0.32 : i == 1 ? 0.58 : i == 2 ? 0.86 : i == 3 ? 1.22 : i == 4 ? 1.5 : 1.95;
      float R = i == 0 ? 0.03 : i == 1 ? 0.085 : i == 2 ? 0.045 : i == 3 ? 0.13 : i == 4 ? 0.028 : 0.2;
      float I = i == 0 ? 0.09 : i == 1 ? 0.035 : i == 2 ? 0.06 : i == 3 ? 0.028 : i == 4 ? 0.08 : 0.018;
      vec2 c = uSun + ax * t;
      float g = octa((p - c) * asp);
      float body = 1.0 - smoothstep(R * 0.7, R, g);
      float rim = (1.0 - smoothstep(0.0, R * 0.12, abs(g - R * 0.92))) * 0.6;
      vec3 gc = mod(fi, 2.0) < 0.5 ? uGold : mix(uCream, uGold, 0.3);
      add += gc * (body * 0.6 + rim) * I;
    }
    add *= k;
#ifdef RAYS
    // god rays: march from this pixel toward the sun; open haze carries light, buildings cut shafts
    if (uFlare.z > 0.001) {
      vec2 dir = uSun - p;
      float L = length(dir * asp);
      if (L < 1.6) {
        float acc = 0.0;
        float jit = holoHash(gl_FragCoord.xy) * 0.9;
        for (int s = 0; s < 12; s++) {
          float f = (float(s) + jit) / 12.0;
          vec2 q = p + dir * f * 0.85;
          float lq = length((q - uSun) * asp);
          acc += (1.0 - occR(q)) * exp(-lq * 3.2);
        }
        acc /= 12.0;
        add += uGold * acc * (1.0 - smoothstep(0.2, 1.6, L)) * 0.16 * uFlare.z * k;
      }
    }
#endif
  }
  float m = uFlare.y * vMoonVis;
  if (m > 0.002) {
    vec2 d = (p - uMoon) * asp;
    float r = length(d);
    float disc = 1.0 - smoothstep(0.019, 0.023, r);
    float lit = smoothstep(0.016, 0.026, length(d - vec2(0.01, 0.006)));
    vec3 moonC = mix(uCream, vec3(0.45, 0.62, 0.6), 0.12);
    add += moonC * (disc * (0.05 + 0.62 * lit) + exp(-r * 5.0) * 0.05 + exp(-r * 18.0) * 0.07) * m;
  }
  // the flare may lift a pixel at most to 0.9 (cream, never white blow-out); the scene's own values are untouched
  gl_FragColor = vec4(min(col + add, max(col, vec3(0.9))), 1.0);
}
`;

export type FlareUniforms = {
  sun: THREE.Vector2;
  moon: THREE.Vector2;
  flare: THREE.Vector4;
};

export class FlarePass extends Pass {
  readonly mat: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;
  constructor(shared: Record<string, THREE.IUniform>, rays: boolean) {
    super();
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        ...shared,
        tDiffuse: { value: null },
        tDepth: { value: null },
        uHasDepth: { value: 0 },
        uInvProj: { value: new THREE.Matrix4() },
        uCamWorld: { value: new THREE.Matrix4() },
        uCamPos: { value: new THREE.Vector3() },
        uSun: { value: new THREE.Vector2(-0.7, 0.8) },
        uMoon: { value: new THREE.Vector2(-0.6, 0.8) },
        uTap: { value: new THREE.Vector2(0.01, 0.01) },
        uFlare: { value: new THREE.Vector4(0, 0, 0, 1) },
        uGold: { value: new THREE.Color(0xf2c06b) },
        uCream: { value: new THREE.Color(0xf4f1e9) },
        uGrade: { value: new THREE.Color(1, 1, 1) },
        uExposure: { value: 1 },
        uDusk: { value: 0 },
        uHaze: { value: new THREE.Vector4(0, 0, 0, 0) },
        uHazeD: { value: 3000 },
      },
      defines: rays ? { RAYS: 1 } : {},
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.mat);
  }
  setRays(on: boolean) {
    const has = "RAYS" in this.mat.defines;
    if (has === on) return;
    if (on) this.mat.defines.RAYS = 1;
    else delete this.mat.defines.RAYS;
    this.mat.needsUpdate = true;
  }
  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const u = this.mat.uniforms;
    u.tDiffuse.value = readBuffer.texture;
    u.tDepth.value = readBuffer.depthTexture;
    u.uHasDepth.value = readBuffer.depthTexture ? 1 : 0;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
  dispose() {
    this.mat.dispose();
    this.quad.dispose();
  }
}

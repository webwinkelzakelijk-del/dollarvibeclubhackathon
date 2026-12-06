/**
 * C-10 — the sky behind the floating slab: ONE fullscreen triangle drawn first (opaque list, renderOrder -1e6, no
 * depth), so it costs exactly one draw call on every tier.
 *
 * The camera never looks above the horizon (max 54 deg polar, FOV 34), so "the sky" is the void around and under the
 * slab: a gradient from the haze (= the fog colour, seamless with the faded city edge) down to a deeper tint, a glow
 * toward the sun's place on screen, the sun / moon disc and, at night, a starfield anchored to world directions.
 * Tiers 0-1 compile SKY_LOW: the same gradient + discs, no twinkle (a static sky).
 */
import * as THREE from "three";

const VERT = /* glsl */ `
uniform mat4 uInvProj;
uniform mat4 uCamWorld;
varying vec3 vDir;
varying vec2 vNdc;
void main() {
  vNdc = position.xy;
  vec4 v = uInvProj * vec4(position.xy, 1.0, 1.0);
  v /= v.w;
  vDir = mat3(uCamWorld) * v.xyz;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;

const FRAG = /* glsl */ `
uniform vec3 uHaze;
uniform vec3 uDeep;
uniform vec3 uGlowCol;
uniform vec3 uCream;
uniform vec2 uSun;      // sun NDC
uniform vec2 uMoon;     // moon NDC
uniform vec4 uAmt;      // x sun, y moon, z stars, w aspect
uniform float uTime;
uniform float uPx;      // radians per pixel (star size)
varying vec3 vDir;
varying vec2 vNdc;

float h31(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }

void main() {
  vec3 d = normalize(vDir);
  float down = clamp(-d.y, 0.0, 1.0);
  vec3 col = mix(uHaze, uDeep, smoothstep(0.12, 0.92, down));
  vec2 asp = vec2(uAmt.w, 1.0);
  // warm glow toward the sun (screen space: the sun lives in the upper left of the view)
  float r = length((vNdc - uSun) * asp);
  col += uGlowCol * (exp(-r * 2.4) * 0.22 + exp(-r * 9.0) * 0.3) * uAmt.x;
  col = mix(col, uGlowCol * 0.95 + uCream * 0.05, (1.0 - smoothstep(0.026, 0.034, r)) * uAmt.x);
  // moon: a cream disc with a soft crescent shade + faint halo
  float mr = length((vNdc - uMoon) * asp);
  float disc = 1.0 - smoothstep(0.022, 0.026, mr);
  float shade = smoothstep(0.022, 0.034, length((vNdc - uMoon) * asp - vec2(0.013, 0.007)));
  col += uCream * (disc * (0.05 + 0.32 * shade) + exp(-mr * 7.0) * 0.035) * uAmt.y;
#ifndef SKY_LOW
  // stars: one candidate per direction cell (~12 px), jittered, sub-pixel round, slow twinkle; Outline + rare gold
  if (uAmt.z > 0.01) {
    float cells = 0.9 / max(uPx * 12.0, 1e-5);
    vec3 p = d * cells;
    vec3 id = floor(p);
    float h = h31(id);
    if (h > 0.965) {
      vec3 c = id + 0.25 + 0.5 * vec3(h31(id + 1.3), h31(id + 2.7), h31(id + 4.1));
      float dist = length(p - c) / cells / max(uPx, 1e-6); // px
      float tw = 0.65 + 0.35 * sin(uTime * (0.6 + 2.0 * h31(id + 7.0)) + h * 40.0);
      float s = (1.0 - smoothstep(0.2, 1.4, dist)) * tw * (0.35 + 0.65 * h31(id + 9.0));
      col += mix(uCream, vec3(0.888, 0.527, 0.147), step(0.993, h)) * s * 0.55 * uAmt.z * smoothstep(0.02, 0.25, down + 0.2);
    }
  }
#endif
  gl_FragColor = vec4(min(col, vec3(0.88)), 1.0);
  #include <colorspace_fragment>
}
`;

export type Sky = {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  setLow: (low: boolean) => void;
  /** per drawn frame: camera matrices + screen scale */
  sync: (cam: THREE.PerspectiveCamera, w: number, h: number) => void;
  dispose: () => void;
};

export function createSky(time: THREE.IUniform<number>, low: boolean): Sky {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uInvProj: { value: new THREE.Matrix4() },
      uCamWorld: { value: new THREE.Matrix4() },
      uHaze: { value: new THREE.Color() },
      uDeep: { value: new THREE.Color() },
      uGlowCol: { value: new THREE.Color() },
      uCream: { value: new THREE.Color(0xf4f1e9) },
      uSun: { value: new THREE.Vector2(-0.7, 0.8) },
      uMoon: { value: new THREE.Vector2(-0.6, 0.8) },
      uAmt: { value: new THREE.Vector4(0, 0, 0, 1) },
      uTime: time,
      uPx: { value: 0.0006 },
    },
    defines: low ? { SKY_LOW: 1 } : {},
    vertexShader: VERT,
    fragmentShader: FRAG,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "holo-daynight:sky";
  mesh.frustumCulled = false;
  mesh.renderOrder = -1e6;
  mesh.raycast = () => {};
  mesh.userData.collide = false;
  const u = mat.uniforms;
  return {
    mesh,
    mat,
    setLow: (l) => {
      const has = "SKY_LOW" in mat.defines;
      if (has === l) return;
      if (l) mat.defines.SKY_LOW = 1;
      else delete mat.defines.SKY_LOW;
      mat.needsUpdate = true;
    },
    sync: (cam, w, h) => {
      (u.uInvProj.value as THREE.Matrix4).copy(cam.projectionMatrixInverse);
      (u.uCamWorld.value as THREE.Matrix4).copy(cam.matrixWorld);
      (u.uAmt.value as THREE.Vector4).w = w / Math.max(1, h);
      u.uPx.value = THREE.MathUtils.degToRad(cam.fov) / Math.max(1, h);
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

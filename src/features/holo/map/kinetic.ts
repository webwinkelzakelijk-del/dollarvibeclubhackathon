/**
 * H-2 — RGB KINETIC pass (our own GLSL; no third-party code or displacement images).
 * One fullscreen draw in the map's EffectComposer, enabled only while `uKinetic` > 0.001:
 *  - displacement from a procedural flow field (2-octave value-noise curl-ish field, animated by time)
 *  - pushed along the motion direction (drag) and/or radially (zoom / fly-through)
 *  - RGB split: R, G, B sampled at different offsets along that direction
 * Strength 0..1 comes from camera screen velocity (smoothed) and GSAP-timed pulses (transitions).
 */
import * as THREE from "three";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";

export const KineticShader = {
  name: "HoloKineticShader",
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uKinetic: { value: 0 },
    uDir: { value: new THREE.Vector2(1, 0) },
    uRadial: { value: 0 },
    uTime: { value: 0 },
    uAspect: { value: 1 },
    uOctaves: { value: 2 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uKinetic;
    uniform vec2 uDir;
    uniform float uRadial;
    uniform float uTime;
    uniform float uAspect;
    uniform float uOctaves;
    varying vec2 vUv;

    float kh(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
    float kn(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(kh(i), kh(i + vec2(1.0, 0.0)), u.x), mix(kh(i + vec2(0.0, 1.0)), kh(i + vec2(1.0, 1.0)), u.x), u.y);
    }
    // flow vector from the gradient of a small noise field, rotated 90 deg (swirly, divergence-free-ish)
    vec2 flow(vec2 p) {
      float e = 0.07;
      float n0 = kn(p);
      float nx = kn(p + vec2(e, 0.0));
      float ny = kn(p + vec2(0.0, e));
      vec2 g = vec2(nx - n0, ny - n0) / e;
      if (uOctaves > 1.5) {
        vec2 q = p * 2.3 + 5.1;
        float m0 = kn(q);
        g += 0.5 * vec2(kn(q + vec2(e, 0.0)) - m0, kn(q + vec2(0.0, e)) - m0) / e;
      }
      return vec2(g.y, -g.x);
    }

    void main() {
      float k = uKinetic;
      vec2 c = vUv - 0.5;
      vec2 p = vec2(c.x * uAspect, c.y) * 3.2 + vec2(uTime * 0.35, -uTime * 0.21);
      vec2 f = flow(p);
      // stronger towards the edges, the centre stays readable
      float edge = mix(0.45, 1.0, smoothstep(0.05, 0.75, length(c) * 1.6));
      vec2 dir = normalize(uDir + 1e-5);
      vec2 rad = c * uRadial;
      vec2 disp = (f * 0.022 + dir * 0.03 + rad * 0.1) * k * edge;
      float split = (0.006 + 0.02 * k) * k * edge;
      vec2 sdir = normalize(dir + rad * 3.0 + 1e-5);
      vec4 g = texture2D(tDiffuse, vUv + disp);
      float r = texture2D(tDiffuse, vUv + disp * 1.25 + sdir * split).r;
      float b = texture2D(tDiffuse, vUv + disp * 0.75 - sdir * split).b;
      gl_FragColor = vec4(r, g.g, b, g.a);
    }
  `,
};

export function createKineticPass(): ShaderPass {
  const pass = new ShaderPass(KineticShader);
  pass.enabled = false;
  return pass;
}

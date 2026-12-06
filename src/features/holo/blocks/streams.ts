/**
 * C-2 — DATA STREAMS: a thin vertical light beam rising from a brand's roof with packets travelling up it, while
 * the brand has a launch live or within 24 h (Active teal beacon) or has people in it (faint Outline cream).
 * One instanced mesh (a camera-facing vertical quad per brand), animated only by the shared uTime; the CPU writes
 * attributes only when the stream list or a building changes. Width never drops under ~1.5 px, so the beams double
 * as "something is happening here" markers at far zoom.
 */
import * as THREE from "three";

export type StreamKind = "online" | "launch";

const VERT = /* glsl */ `
attribute vec4 aStream; // kind (0 off, 1 online, 2 launch), intensity, roof height (world), seed
uniform float uViewportH;
uniform float uH;
uniform float uReveal;
varying vec2 vUv;
varying vec4 vS;
varying float vWpp;
void main() {
  vec3 base = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz + vec3(0.0, aStream.z, 0.0);
  vec2 f = cameraPosition.xz - base.xz;
  float fl = length(f);
  f = fl > 1e-3 ? f / fl : vec2(0.0, 1.0);
  vec3 right = vec3(f.y, 0.0, -f.x);
  vec4 cc = projectionMatrix * viewMatrix * vec4(base, 1.0);
  float wpp = cc.w * 2.0 / (projectionMatrix[1][1] * uViewportH);
  float w = max(2.4, 7.0 * wpp);
  float on = step(0.5, aStream.x) * smoothstep(0.9, 1.0, uReveal);
  vec3 p = base + right * position.x * w * on + vec3(0.0, (position.y + 0.5) * uH * on, 0.0);
  vUv = uv;
  vS = aStream;
  vWpp = wpp;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

const FRAG = /* glsl */ `
uniform float uTime;
uniform float uGain;
uniform vec3 uTeal;
uniform vec3 uCream;
uniform float uH;
varying vec2 vUv;
varying vec4 vS;
varying float vWpp;
void main() {
  if (vS.x < 0.5) discard;
  float x = abs(vUv.x - 0.5) * 2.0;
  float y = vUv.y;
  float core = exp(-x * x * 14.0);
  // packets: short bright dashes travelling up (two lanes of phase), faster for launches
  float sp = vS.x > 1.5 ? 0.55 : 0.32;
  float ph = fract(y * 7.0 - uTime * sp + vS.w * 9.0);
  float pk = smoothstep(0.0, 0.05, ph) * (1.0 - smoothstep(0.05, 0.22, ph));
  float ph2 = fract(y * 11.0 - uTime * sp * 1.6 + vS.w * 3.0);
  float pk2 = smoothstep(0.0, 0.04, ph2) * (1.0 - smoothstep(0.04, 0.12, ph2)) * 0.6;
  float fade = smoothstep(0.0, 0.04, y) * pow(1.0 - y, 1.3);
  // launch beacon (live or within 24 h) = Active teal, bright; people online in the room = faint Outline cream
  vec3 col = vS.x > 1.5 ? uTeal : uCream * 0.55;
  float I = (core * 0.6 + (pk + pk2) * core * 2.0) * fade * vS.y * uGain;
  gl_FragColor = vec4(col * I, 1.0);
}
`;

export function createStreams(cap: () => number, time: { value: number }, gain: { value: number }, reveal: { value: number }) {
  const geo = new THREE.PlaneGeometry(1, 1);
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: time,
      uGain: gain,
      uReveal: reveal,
      uViewportH: { value: 900 },
      uH: { value: 190 },
      uTeal: { value: new THREE.Color("#72C6BD") },
      uCream: { value: new THREE.Color("#F4F1E9") },
    },
  });
  let mesh: THREE.InstancedMesh | null = null;
  let attr: THREE.InstancedBufferAttribute | null = null;
  const alloc = (n: number) => {
    const g = geo.clone();
    attr = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    g.setAttribute("aStream", attr);
    const m = new THREE.InstancedMesh(g, mat, n);
    m.name = "holo-blocks:streams";
    m.frustumCulled = false;
    m.renderOrder = 6;
    m.userData.collide = false;
    m.count = 0;
    return m;
  };
  return {
    /** (re)allocate when the block capacity changes; returns the mesh to add to the scene */
    ensure(): THREE.InstancedMesh {
      const n = cap();
      if (!mesh || mesh.instanceMatrix.count !== n) {
        mesh?.geometry.dispose();
        mesh?.removeFromParent();
        mesh = alloc(n);
      }
      return mesh;
    },
    /** write one slot: kind 0 off; x, z ground centre; roof (m) */
    write(slot: number, kind: 0 | 1 | 2, x: number, y: number, z: number, roof: number, seed: number) {
      if (!mesh || !attr || slot >= mesh.instanceMatrix.count) return;
      const e = mesh.instanceMatrix.array as Float32Array;
      const o = slot * 16;
      e.fill(0, o, o + 16);
      e[o] = e[o + 5] = e[o + 10] = e[o + 15] = 1;
      e[o + 12] = x;
      e[o + 13] = y;
      e[o + 14] = z;
      const a = attr.array as Float32Array;
      a[slot * 4] = kind;
      a[slot * 4 + 1] = kind === 2 ? 1 : 0.8;
      a[slot * 4 + 2] = roof;
      a[slot * 4 + 3] = seed;
    },
    flush(count: number) {
      if (!mesh || !attr) return;
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      attr.needsUpdate = true;
    },
    setViewportH(h: number) {
      mat.uniforms.uViewportH.value = h;
    },
    dispose() {
      mesh?.geometry.dispose();
      geo.dispose();
      mat.dispose();
    },
  };
}

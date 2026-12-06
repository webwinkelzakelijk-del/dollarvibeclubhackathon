/**
 * C-3 — toon materials for the 3D rooms (our own small shaders, brief palette).
 *  - toon: vertex colours, 3-step light ramp, light from the upper left (a world direction set per room),
 *    a faint Outline-tinted rim on lit edges; flat (one step) on tier 0-1.
 *  - glow: unlit vertex colours (teal strips / screens / gold sign light): the only things bright enough to bloom.
 *  - edges: crisp creases (EdgesGeometry) in cream Outline, the same line language as the city's buildings.
 *  - screen: an unlit texture (the owner's room art) with a faint scan line, capped below the bloom threshold.
 * All of them clip at uBuild (room height 0..1) so the room builds up bottom-up when the building opens, and all
 * are `transparent` (opacity 1) so they draw after the city veil (three draws opaque before transparent).
 */
import * as THREE from "three";

/** crease lines: the city's cream building edges (Outline #F4F1E9) */
export const INK = new THREE.Color("#F4F1E9");

const CLIP_VERT = /* glsl */ `
uniform float uH;     // room height (local units) for the build clip
varying float vH;
`;

export function makeToonMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      ${CLIP_VERT}
      attribute vec3 color;
      varying vec3 vC;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vC = color;
        vH = position.y / uH;
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uBuild; uniform vec3 uL; uniform float uFlat; uniform vec3 uRim; uniform float uGain;
      uniform vec3 uTint; // C-10 day/night window light (1,1,1 = unchanged)
      varying float vH; varying vec3 vC; varying vec3 vN; varying vec3 vV;
      void main() {
        if (vH > uBuild * 1.02 + 0.001) discard;
        vec3 n = normalize(vN);
        float d = dot(n, uL);
        float t = uFlat > 0.5 ? 0.86 : (d > 0.5 ? 1.0 : (d > 0.05 ? 0.78 : 0.6));
        vec3 col = vC * t * uGain;
        // thin rim on faces turned away from the eye (reads like a toon highlight on lit corners)
        float rim = uFlat > 0.5 ? 0.0 : smoothstep(0.62, 0.92, 1.0 - max(dot(n, normalize(vV)), 0.0)) * step(0.3, d);
        col = mix(col, uRim, rim * 0.18);
        col *= uTint;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
    uniforms: {
      uBuild: { value: 1 },
      uH: { value: 6 },
      uL: { value: new THREE.Vector3(0, 1, 0) },
      uFlat: { value: 0 },
      uRim: { value: new THREE.Color("#F4F1E9") },
      uGain: { value: 1 },
      uTint: { value: new THREE.Color(1, 1, 1) },
    },
    transparent: true,
    depthWrite: true,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
}

export function makeGlowMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      ${CLIP_VERT}
      attribute vec3 color;
      varying vec3 vC;
      void main() { vC = color; vH = position.y / uH; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uBuild; uniform float uTime; uniform float uGain;
      varying float vH; varying vec3 vC;
      void main() {
        if (vH > uBuild * 1.02 + 0.001) discard;
        float pulse = 0.92 + 0.08 * sin(uTime * 2.2 + vH * 9.0);
        gl_FragColor = vec4(vC * pulse * uGain, 1.0);
        #include <colorspace_fragment>
      }`,
    uniforms: { uBuild: { value: 1 }, uH: { value: 6 }, uTime: { value: 0 }, uGain: { value: 1 } },
    transparent: true,
    depthWrite: true,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
}

export function makeEdgeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      ${CLIP_VERT}
      void main() { vH = position.y / uH; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uBuild; uniform vec3 uInk; uniform float uAlpha;
      varying float vH;
      void main() {
        if (vH > uBuild * 1.02 + 0.001) discard;
        gl_FragColor = vec4(uInk, uAlpha);
        #include <colorspace_fragment>
      }`,
    uniforms: { uBuild: { value: 1 }, uH: { value: 6 }, uInk: { value: INK }, uAlpha: { value: 0.62 } },
    transparent: true,
    depthWrite: false,
  });
}

export function makeScreenMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      ${CLIP_VERT}
      varying vec2 vUv;
      void main() { vUv = uv; vH = position.y / uH; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform float uHas; uniform float uBuild; uniform float uTime;
      uniform vec3 uBg; uniform vec3 uScan;
      varying vec2 vUv; varying float vH;
      void main() {
        if (vH > uBuild * 1.02 + 0.001) discard;
        vec4 tex = uHas > 0.5 ? texture2D(uMap, vUv) : vec4(0.0);
        vec3 col = mix(uBg, tex.rgb * 0.82, tex.a);
        float s = fract(vUv.y * 90.0);
        col *= 0.94 + 0.06 * smoothstep(0.0, 0.5, s);
        float sweep = smoothstep(0.0, 0.02, abs(fract(uTime * 0.12) - vUv.y));
        col = mix(uScan * 0.5, col, 0.25 + 0.75 * sweep);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
    uniforms: {
      uMap: { value: null },
      uHas: { value: 0 },
      uBuild: { value: 1 },
      uH: { value: 6 },
      uTime: { value: 0 },
      uBg: { value: new THREE.Color("#0C1017") },
      uScan: { value: new THREE.Color("#72C6BD") },
    },
    transparent: true,
    depthWrite: true,
  });
}

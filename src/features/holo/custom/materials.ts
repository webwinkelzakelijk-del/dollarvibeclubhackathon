/**
 * R-2 — THEME APPLICATION: the brand space's few shaders (our own, brief palette, no over-glow).
 * All materials share ONE lighting uniform block (`LightUniforms`), so switching a lighting preset or theme is a
 * uniform write, never a rebuild. Animation runs from one uTime uniform (perf framework).
 *  - surface: the shell (walls / floor / ceiling in ONE mesh; aSurf picks the surface) with procedural toon patterns
 *    (plain, panels, tiles, wood, terrazzo, concrete, carpet, grid) computed from world-plane coordinates.
 *  - toon: all furniture parts (vertex colours, 3-step ramp, faint cream rim).
 *  - glow: unlit strips / lamps / screens, gain capped below the bloom threshold.
 *  - edges: cream crease lines (the city's line language).
 *  - atlas: unlit textured quads for media slots + signs (one canvas atlas, one draw call).
 */
import * as THREE from "three";

export type LightUniforms = {
  uL: { value: THREE.Vector3 };
  uKey: { value: THREE.Color };
  uAmb: { value: THREE.Color };
  uRamp: { value: THREE.Vector3 };
  uLevel: { value: number };
  uGlow: { value: number };
  uWallGrad: { value: number };
  uTime: { value: number };
  uFlat: { value: number };
  uRim: { value: THREE.Color };
  /** cutaway: (view dir x, view dir z, on 0..1) and the skirting height walls fold down to */
  uCut: { value: THREE.Vector3 };
  uCutH: { value: number };
  /** max linear luminance of lit surfaces: keeps walls / floors / furniture under the map's bloom threshold */
  uMaxLum: { value: number };
};

export function makeLightUniforms(): LightUniforms {
  return {
    uL: { value: new THREE.Vector3(-0.5, 1, 0.4).normalize() },
    uKey: { value: new THREE.Color(1, 1, 1) },
    uAmb: { value: new THREE.Color(0.3, 0.3, 0.3) },
    uRamp: { value: new THREE.Vector3(1, 0.8, 0.62) },
    uLevel: { value: 1 },
    uGlow: { value: 0.9 },
    uWallGrad: { value: 0.1 },
    uTime: { value: 0 },
    uFlat: { value: 0 },
    uRim: { value: new THREE.Color("#F4F1E9") },
    uCut: { value: new THREE.Vector3(0, -1, 0) },
    uCutH: { value: 0.35 },
    uMaxLum: { value: 0.28 },
  };
}

/** walls whose inward normal points along the view fold down to a skirting (R-1's orbiting third-person camera) */
const CUT_GLSL = /* glsl */ `
uniform vec3 uCut; uniform float uCutH;
vec3 cutPos(vec3 p, vec2 n) {
  float k = uCut.z * smoothstep(0.2, 0.55, dot(n, uCut.xy));
  p.y = mix(p.y, min(p.y, uCutH), k);
  return p;
}`;

const LIGHT_GLSL = /* glsl */ `
uniform vec3 uL; uniform vec3 uKey; uniform vec3 uAmb; uniform vec3 uRamp; uniform float uLevel; uniform float uFlat; uniform vec3 uRim; uniform float uMaxLum;
// soft luminance cap (keeps the hue): light themes stay below the bloom threshold, never blow out
vec3 capLum(vec3 c) { float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); return c * min(1.0, uMaxLum / max(l, 1e-4)); }
vec3 toonLight(vec3 base, vec3 n, vec3 v) {
  float d = dot(n, uL);
  float t = uFlat > 0.5 ? uRamp.y : (d > 0.45 ? uRamp.x : (d > 0.0 ? uRamp.y : uRamp.z));
  vec3 col = base * (uAmb + uKey * t) * uLevel;
  float rim = uFlat > 0.5 ? 0.0 : smoothstep(0.6, 0.95, 1.0 - max(dot(n, v), 0.0)) * step(0.2, d);
  col = mix(col, uRim * 0.7, rim * 0.12);
  return capLum(col); // never blow out (Kevin: no white blow-out)
}`;

/* ------------------------------------------------------------------ surface ------------------------------------------------------------------ */

export type SurfaceUniforms = {
  uBase: { value: THREE.Color[] };
  uStyle: { value: THREE.Vector3 };
  uScale: { value: THREE.Vector3 };
  uLine: { value: THREE.Color };
  uHideCeil: { value: number };
};

export function makeSurfaceMaterial(L: LightUniforms): THREE.ShaderMaterial & { uniforms: SurfaceUniforms & LightUniforms } {
  const own: SurfaceUniforms = {
    uBase: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color()] },
    uStyle: { value: new THREE.Vector3(1, 2, 0) },
    uScale: { value: new THREE.Vector3(1, 1, 1) },
    uLine: { value: new THREE.Color("#72C6BD") },
    uHideCeil: { value: 0 },
  };
  const m = new THREE.ShaderMaterial({
    uniforms: { ...L, ...own },
    vertexShader: /* glsl */ `
      attribute float aSurf;
      ${CUT_GLSL}
      varying vec2 vP; varying float vS; varying vec3 vN; varying vec3 vV; varying float vY;
      void main() {
        vec3 pos = aSurf < 0.5 ? cutPos(position, normal.xz) : position;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vP = uv; vS = aSurf; vY = position.y;
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      ${LIGHT_GLSL}
      uniform vec3 uBase[3]; uniform vec3 uStyle; uniform vec3 uScale; uniform vec3 uLine; uniform float uHideCeil; uniform float uWallGrad; uniform float uTime; uniform float uGlow;
      varying vec2 vP; varying float vS; varying vec3 vN; varying vec3 vV; varying float vY;
      float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vnoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
      float lineAA(float x, float w) { float d = min(fract(x), 1.0 - fract(x)); float fw = fwidth(x); return 1.0 - smoothstep(w, w + fw * 1.2, d); }
      // returns colour multiplier (rgb) and line amount in a
      vec4 pattern(float style, vec2 p, float sc) {
        p /= sc;
        if (style < 0.5) return vec4(1.0, 1.0, 1.0, 0.0);                         // plain
        if (style < 1.5) {                                                       // panels 2 x 1.25
          vec2 q = vec2(p.x / 2.0, p.y / 1.25);
          float l = max(lineAA(q.x, 0.012), lineAA(q.y, 0.016));
          float s = 0.96 + 0.06 * h21(floor(q));
          return vec4(vec3(s * (1.0 - 0.28 * l)), 0.0);
        }
        if (style < 2.5) {                                                       // tiles 1 x 1
          float l = max(lineAA(p.x, 0.02), lineAA(p.y, 0.02));
          float c = mod(floor(p.x) + floor(p.y), 2.0);
          return vec4(vec3((0.97 + 0.05 * c) * (1.0 - 0.32 * l)), 0.0);
        }
        if (style < 3.5) {                                                       // wood planks
          float row = floor(p.y / 0.22);
          float off = h21(vec2(row, 3.0)) * 2.0;
          float seg = floor((p.x + off) / 1.8);
          float tone = 0.88 + 0.2 * h21(vec2(row, seg));
          float grain = 0.96 + 0.04 * sin((p.x + off) * 9.0 + vnoise(vec2(p.x * 2.0, row)) * 6.0);
          float l = max(lineAA(p.y / 0.22, 0.03), lineAA((p.x + off) / 1.8, 0.008));
          return vec4(vec3(tone * grain * (1.0 - 0.35 * l)), 0.0);
        }
        if (style < 4.5) {                                                       // terrazzo
          vec2 g = p * 7.0; vec2 c = floor(g); vec2 f = fract(g) - 0.5;
          float r = h21(c); vec2 o = vec2(h21(c + 7.1), h21(c + 3.3)) - 0.5;
          float chip = 1.0 - smoothstep(0.1 + 0.12 * r, 0.14 + 0.12 * r, length(f - o * 0.5));
          float k = h21(c + 11.0);
          vec3 tint = k < 0.33 ? vec3(1.25) : (k < 0.66 ? vec3(0.7) : vec3(1.2, 1.05, 0.8));
          return vec4(mix(vec3(1.0), tint, chip * step(0.35, r)), 0.0);
        }
        if (style < 5.5) {                                                       // concrete (formwork + mottling + tie holes)
          float m = 0.9 + 0.14 * vnoise(p * 1.3) + 0.05 * vnoise(p * 6.0);
          vec2 q = vec2(p.x / 2.4, p.y / 1.2);
          float l = max(lineAA(q.x, 0.006), lineAA(q.y, 0.008));
          vec2 hq = fract(q) - vec2(0.25, 0.5); vec2 hq2 = fract(q) - vec2(0.75, 0.5);
          float hole = 1.0 - smoothstep(0.02, 0.035, min(length(hq * vec2(2.4, 1.2)), length(hq2 * vec2(2.4, 1.2))));
          return vec4(vec3(m * (1.0 - 0.18 * l) * (1.0 - 0.35 * hole)), 0.0);
        }
        if (style < 6.5) {                                                       // carpet
          float n = 0.93 + 0.1 * vnoise(p * 18.0);
          float st = 0.97 + 0.03 * step(0.5, fract(p.x * 1.5));
          return vec4(vec3(n * st), 0.0);
        }
        float l = max(lineAA(p.x, 0.012), lineAA(p.y, 0.012));                    // grid (teal lines)
        float l2 = max(lineAA(p.x * 4.0, 0.02), lineAA(p.y * 4.0, 0.02)) * 0.25;
        return vec4(vec3(1.0), max(l, l2));
      }
      void main() {
        int si = int(vS + 0.5);
        if (si == 2 && uHideCeil > 0.5) discard;
        vec3 base = si == 0 ? uBase[0] : (si == 1 ? uBase[1] : uBase[2]);
        float style = si == 0 ? uStyle.x : (si == 1 ? uStyle.y : uStyle.z);
        float sc = si == 0 ? uScale.x : (si == 1 ? uScale.y : uScale.z);
        vec4 pat = pattern(style, vP, sc);
        vec3 n = normalize(vN);
        vec3 col = toonLight(base * pat.rgb, n, normalize(vV));
        // walls: soft floor contact shade + preset gradient (daylight brighter at the top, neon pooled low)
        if (si == 0) {
          col *= 0.82 + 0.18 * smoothstep(0.0, 0.9, vY);
          col *= 1.0 + uWallGrad * (clamp(vY / 5.0, 0.0, 1.0) - 0.5);
        }
        col = capLum(col);
        col = mix(col, uLine * 0.5 * uGlow, pat.a * 0.38);
        gl_FragColor = vec4(min(col, vec3(0.92)), 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.FrontSide,
  });
  return m as THREE.ShaderMaterial & { uniforms: SurfaceUniforms & LightUniforms };
}

/* ------------------------------------------------------------------ items ------------------------------------------------------------------ */

export function makeToonMaterial(L: LightUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...L },
    vertexShader: /* glsl */ `
      attribute vec3 color; attribute vec2 aCut;
      ${CUT_GLSL}
      varying vec3 vC; varying vec3 vN; varying vec3 vV;
      void main() {
        vC = color;
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(cutPos(position, aCut), 1.0);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      ${LIGHT_GLSL}
      varying vec3 vC; varying vec3 vN; varying vec3 vV;
      void main() {
        gl_FragColor = vec4(toonLight(vC, normalize(vN), normalize(vV)), 1.0);
        #include <colorspace_fragment>
      }`,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
}

export function makeGlowMaterial(L: LightUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: L.uTime, uGlow: L.uGlow, uCut: L.uCut, uCutH: L.uCutH },
    vertexShader: /* glsl */ `
      attribute vec3 color; attribute vec2 aCut;
      ${CUT_GLSL}
      varying vec3 vC; varying float vY;
      void main() { vC = color; vec4 wp = modelMatrix * vec4(cutPos(position, aCut), 1.0); vY = wp.y + wp.x * 0.3; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uGlow;
      varying vec3 vC; varying float vY;
      void main() {
        float pulse = 0.93 + 0.07 * sin(uTime * 1.8 + vY * 1.7);
        gl_FragColor = vec4(min(vC * pulse * (0.55 + 0.45 * uGlow), vec3(0.95)), 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

export function makeEdgeMaterial(L: LightUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uInk: { value: new THREE.Color("#F4F1E9") }, uAlpha: { value: 0.5 }, uCut: L.uCut, uCutH: L.uCutH },
    vertexShader: /* glsl */ `attribute vec2 aCut;
      ${CUT_GLSL}
      void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(cutPos(position, aCut), 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uInk; uniform float uAlpha;
      void main() { gl_FragColor = vec4(uInk, uAlpha);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  });
}

export function makeAtlasMaterial(map: THREE.Texture, L: LightUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uMap: { value: map }, uTime: L.uTime, uCut: L.uCut, uCutH: L.uCutH },
    vertexShader: /* glsl */ `
      attribute vec2 aCut;
      ${CUT_GLSL}
      varying vec2 vUv; varying float vY;
      void main() { vUv = uv; vec4 wp = modelMatrix * vec4(cutPos(position, aCut), 1.0); vY = wp.y; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform float uTime;
      varying vec2 vUv; varying float vY;
      void main() {
        vec4 t = texture2D(uMap, vUv);
        if (t.a < 0.04) discard;
        vec3 col = t.rgb * 0.86;
        col *= 0.96 + 0.04 * smoothstep(0.2, 0.8, fract(vUv.y * 380.0)); // faint scan lines
        gl_FragColor = vec4(min(col, vec3(0.9)), t.a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -8,
  });
}

export function makeParticleMaterial(L: LightUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: L.uTime, uCol: { value: new THREE.Color("#F4F1E9") }, uBox: { value: new THREE.Vector3(16, 5, 12) }, uMode: { value: 0 }, uSize: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uTime; uniform vec3 uBox; uniform float uMode; uniform float uSize;
      attribute vec4 aSeed;
      varying float vA; varying float vK;
      void main() {
        vec3 p = aSeed.xyz * uBox - vec3(uBox.x * 0.5, 0.0, uBox.z * 0.5);
        float t = uTime * (0.4 + aSeed.w * 0.6);
        // modes: 1 dust, 2 fireflies, 3 sparkles, 4 snow, 5 bubbles, 6 confetti
        float fall = (uMode > 3.5 && uMode < 4.5) || uMode > 5.5 ? 1.0 : 0.0;
        float rise = uMode > 4.5 && uMode < 5.5 ? 1.0 : 0.0;
        float drift = 1.0 - fall - rise;
        p.y = mod(p.y - fall * t * 0.6 + rise * t * 0.5 + drift * sin(t + aSeed.x * 6.28) * 0.3, uBox.y);
        p.x += sin(t * 0.7 + aSeed.z * 9.0) * (0.25 + drift * 0.3);
        p.z += cos(t * 0.5 + aSeed.x * 7.0) * 0.25;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = uMode > 1.5 && uMode < 3.5 ? 0.5 + 0.5 * sin(uTime * 3.0 + aSeed.w * 40.0) : 1.0; // fireflies / sparkles twinkle
        vA = tw * smoothstep(0.0, 0.4, p.y) * smoothstep(uBox.y, uBox.y - 0.6, p.y);
        vK = aSeed.w;
        float px = uSize * (uMode > 5.5 ? 2.6 : (uMode > 4.5 ? 3.2 : 1.8)) * (0.6 + aSeed.w * 0.6) * (24.0 / max(1.0, -mv.z));
        gl_PointSize = clamp(px, 1.0, 7.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uCol; uniform float uMode;
      varying float vA; varying float vK;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        float a = uMode > 4.5 && uMode < 5.5 ? smoothstep(0.5, 0.42, d) * smoothstep(0.28, 0.4, d) : smoothstep(0.5, 0.1, d);
        if (uMode > 5.5) a = step(abs(c.x), 0.35) * step(abs(c.y), 0.2);
        vec3 col = uCol;
        if (uMode > 5.5) col = vK < 0.33 ? vec3(0.95, 0.75, 0.42) : (vK < 0.66 ? vec3(0.45, 0.78, 0.74) : vec3(0.96, 0.95, 0.91));
        gl_FragColor = vec4(col * 0.85, a * vA * 0.7);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  });
}

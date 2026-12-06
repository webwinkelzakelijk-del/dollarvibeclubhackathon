/**
 * R-1 — materials of the brand space: C-3's room look (3-step toon ramp lit from the upper left, faint Outline rim,
 * cream crease lines, unlit teal / gold glow, a scan-lined screen), plus a CUTAWAY: every outer-wall vertex carries
 * its inward normal (aCut); a wall the camera looks through is folded down to a skirting (uCutH), so the visitor
 * always sees into the space whatever the orbit. All share uniform objects (one light, one view direction, one time).
 */
import * as THREE from "three";

export const PAL = {
  canvas: new THREE.Color("#10151D"),
  outline: new THREE.Color("#F4F1E9"),
  signs: new THREE.Color("#F2C06B"),
  active: new THREE.Color("#72C6BD"),
  shadows: new THREE.Color("#566675"),
};

export type SpaceUniforms = {
  uL: { value: THREE.Vector3 };
  uView: { value: THREE.Vector2 };
  uCutH: { value: number };
  uTime: { value: number };
  uFlat: { value: number };
  uGain: { value: number };
  uGlowGain: { value: number };
};

export function makeUniforms(): SpaceUniforms {
  return {
    uL: { value: new THREE.Vector3(-0.142, 0.75, 0.636).normalize() },
    uView: { value: new THREE.Vector2(-0.7071, -0.7071) },
    uCutH: { value: 0.32 },
    uTime: { value: 0 },
    uFlat: { value: 0 },
    uGain: { value: 1 },
    uGlowGain: { value: 1 },
  };
}

const CUT = /* glsl */ `
attribute vec2 aCut;
uniform vec2 uView;
uniform float uCutH;
vec3 cutaway(vec3 p) {
  float front = dot(aCut, uView);
  float a = smoothstep(0.2, 0.55, front);
  p.y = mix(p.y, min(p.y, uCutH), a);
  return p;
}
`;

export function makeToon(u: SpaceUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      ${CUT}
      attribute vec3 color;
      varying vec3 vC; varying vec3 vN; varying vec3 vV;
      void main() {
        vC = color;
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(cutaway(position), 1.0);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uL; uniform float uFlat; uniform float uGain;
      varying vec3 vC; varying vec3 vN; varying vec3 vV;
      void main() {
        vec3 n = normalize(vN);
        float d = dot(n, uL);
        float t = uFlat > 0.5 ? 0.86 : (d > 0.5 ? 1.0 : (d > 0.05 ? 0.78 : 0.6));
        vec3 col = vC * t * uGain;
        float rim = uFlat > 0.5 ? 0.0 : smoothstep(0.62, 0.92, 1.0 - max(dot(n, normalize(vV)), 0.0)) * step(0.3, d);
        col = mix(col, vec3(0.957, 0.945, 0.914), rim * 0.16);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
    uniforms: { uL: u.uL, uView: u.uView, uCutH: u.uCutH, uFlat: u.uFlat, uGain: u.uGain },
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
}

export function makeGlow(u: SpaceUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      ${CUT}
      attribute vec3 color;
      varying vec3 vC; varying float vY;
      void main() { vC = color; vec3 p = cutaway(position); vY = p.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uGlowGain;
      varying vec3 vC; varying float vY;
      void main() {
        float pulse = 0.93 + 0.07 * sin(uTime * 2.0 + vY * 3.0);
        gl_FragColor = vec4(vC * pulse * uGlowGain, 1.0);
        #include <colorspace_fragment>
      }`,
    uniforms: { uView: u.uView, uCutH: u.uCutH, uTime: u.uTime, uGlowGain: u.uGlowGain },
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
}

export function makeEdges(u: SpaceUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      ${CUT}
      void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(cutaway(position), 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uAlpha;
      void main() {
        gl_FragColor = vec4(vec3(0.957, 0.945, 0.914), uAlpha);
        #include <colorspace_fragment>
      }`,
    uniforms: { uView: u.uView, uCutH: u.uCutH, uAlpha: { value: 0.58 } },
    transparent: true,
    depthWrite: false,
  });
}

/** textured quads (sign, logo, posters, floor labels) from one canvas atlas */
export function makeAtlas(tex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      void main() {
        vec4 t = texture2D(uMap, vUv);
        if (t.a < 0.02) discard;
        gl_FragColor = vec4(t.rgb * 0.9, t.a);
        #include <colorspace_fragment>
      }`,
    uniforms: { uMap: { value: tex } },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

/** a screen slot: owner media / R-3's shared screen or webcam (video texture), scan lines, capped below bloom */
export function makeScreen(u: SpaceUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform float uHas; uniform float uTime; uniform float uLive; uniform float uMirror;
      uniform vec4 uFit;
      varying vec2 vUv;
      void main() {
        vec2 uv = vUv;
        if (uMirror > 0.5) uv.x = 1.0 - uv.x;
        // contain-fit: uFit = scale.xy, offset.xy
        vec2 q = (uv - uFit.zw) / uFit.xy;
        vec3 bg = vec3(0.047, 0.063, 0.09);
        vec3 col = bg;
        if (uHas > 0.5 && q.x >= 0.0 && q.x <= 1.0 && q.y >= 0.0 && q.y <= 1.0) col = texture2D(uMap, q).rgb * (uLive > 0.5 ? 0.9 : 0.82);
        float s = fract(vUv.y * 120.0);
        col *= 0.95 + 0.05 * smoothstep(0.0, 0.5, s);
        float sweep = smoothstep(0.0, 0.015, abs(fract(uTime * 0.1) - vUv.y));
        col = mix(vec3(0.447, 0.776, 0.741) * 0.45, col, 0.3 + 0.7 * sweep);
        // live badge corner glow
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
    uniforms: {
      uMap: { value: null },
      uHas: { value: 0 },
      uTime: u.uTime,
      uLive: { value: 0 },
      uMirror: { value: 0 },
      uFit: { value: new THREE.Vector4(1, 1, 0, 0) },
    },
  });
}

/** stylised figures: instanced, instance colour, the same toon ramp */
export function makeFigure(u: SpaceUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute vec3 color;
      varying vec3 vC; varying vec3 vN; varying float vPart;
      void main() {
        vec3 ic = vec3(1.0);
        #ifdef USE_INSTANCING_COLOR
          ic = instanceColor;
        #endif
        // color.r = 1 body (instance colour), 0 head / face (cream-tinted)
        vC = mix(vec3(0.86, 0.84, 0.8), ic, color.r);
        vPart = color.g;
        mat4 im = mat4(1.0);
        #ifdef USE_INSTANCING
          im = instanceMatrix;
        #endif
        vN = normalize(mat3(modelMatrix) * mat3(im) * normal);
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * im * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uL; uniform float uGain;
      varying vec3 vC; varying vec3 vN; varying float vPart;
      void main() {
        float d = dot(normalize(vN), uL);
        float t = d > 0.45 ? 1.0 : (d > 0.0 ? 0.8 : 0.62);
        vec3 col = vC * t * uGain;
        // visor band on the head (teal, dim)
        col = mix(col, vec3(0.447, 0.776, 0.741) * 0.7, vPart);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
    uniforms: { uL: u.uL, uGain: u.uGain },
  });
}

/** inverted-hull outline for the figures (cream), shares the figure instance matrices */
export function makeFigureOutline(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      uniform float uW;
      void main() {
        mat4 im = mat4(1.0);
        #ifdef USE_INSTANCING
          im = instanceMatrix;
        #endif
        vec3 p = position + normal * uW;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * im * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      void main() { gl_FragColor = vec4(vec3(0.957, 0.945, 0.914) * 0.92, 1.0);
        #include <colorspace_fragment>
      }`,
    uniforms: { uW: { value: 0.035 } },
    side: THREE.BackSide,
  });
}

/** flat unlit rings (self marker, walk target, seat glow): colour + alpha, pulsing */
export function makeRing(u: SpaceUniforms, color: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uC; uniform float uA; uniform float uTime; varying vec2 vUv;
      void main() {
        float r = length(vUv - 0.5) * 2.0;
        float ring = smoothstep(0.72, 0.8, r) * (1.0 - smoothstep(0.9, 1.0, r));
        float inner = (1.0 - smoothstep(0.0, 0.8, r)) * 0.12;
        float a = (ring + inner) * uA * (0.8 + 0.2 * sin(uTime * 4.0));
        if (a < 0.01) discard;
        gl_FragColor = vec4(uC * 0.85, a);
        #include <colorspace_fragment>
      }`,
    uniforms: { uC: { value: color.clone() }, uA: { value: 1 }, uTime: u.uTime },
    transparent: true,
    depthWrite: false,
  });
}

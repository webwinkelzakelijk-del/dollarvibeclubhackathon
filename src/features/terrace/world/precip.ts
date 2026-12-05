import * as THREE from "three";
import { DOME_MASK_GLSL, rng, type WorldUniforms } from "./shared";

/**
 * GPU precipitation: rain streaks (LineSegments) and snow flakes (Points), all motion in the vertex shader
 * from the shared time uniform (no per-frame CPU work, no allocations). The volume is world-anchored and
 * wraps around the camera's ground target. Drops never fall inside the dome (ellipsoid test) and never
 * draw over the dome on screen (uDomeScreen mask): the stores stay clear.
 */
export type Precip = {
  rain: THREE.LineSegments;
  snow: THREE.Points;
  /** rain / snow intensity 0..1 (draw count scales with it) */
  set: (rain: number, snow: number) => void;
  setMax: (rainMax: number, snowMax: number) => void;
  /** per render: centre of the volume (camera ground target) + viewport height */
  follow: (cx: number, cz: number, viewH: number) => void;
  dispose: () => void;
};

const SPAN = 110;
const H = 30;
const RAIN_MAX = 16000;
const SNOW_MAX = 9000;

export function buildPrecip(u: WorldUniforms): Precip {
  const rand = rng(771);
  const centre = { value: new THREE.Vector2() };
  const viewH = { value: 900 };

  /* ---------------- rain ---------------- */
  const rg = new THREE.BufferGeometry();
  const rs = new Float32Array(RAIN_MAX * 2 * 4);
  for (let i = 0; i < RAIN_MAX; i++) {
    const x = rand() * SPAN,
      z = rand() * SPAN,
      ph = rand(),
      sp = 0.8 + rand() * 0.4;
    rs.set([x, z, ph, sp], i * 8);
    rs.set([x, z, ph, -sp], i * 8 + 4); // negative speed = the streak's lower end
  }
  rg.setAttribute("aSeed", new THREE.BufferAttribute(rs, 4));
  rg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(RAIN_MAX * 2 * 3), 3));
  const rainMat = new THREE.ShaderMaterial({
    uniforms: { uTime: u.uTime, uWind: u.uWind, uDome: u.uDome, uDomeScreen: u.uDomeScreen, uNight: u.uNight, uFlash: u.uFlash, uC: centre, uOpacity: { value: 0.5 } },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed; uniform float uTime; uniform vec2 uWind; uniform vec4 uDome; uniform vec2 uC;
      varying float vA;
      void main() {
        float end = step(aSeed.w, 0.0);
        float sp = abs(aSeed.w);
        float y = fract(aSeed.z - uTime * sp * 0.9) * ${H.toFixed(1)};
        vec2 xz = uC + mod(aSeed.xy - uC + ${(SPAN / 2).toFixed(1)}, ${SPAN.toFixed(1)}) - ${(SPAN / 2).toFixed(1)};
        vec3 dir = normalize(vec3(uWind.x * 0.22, -1.0, uWind.y * 0.22));
        vec3 p = vec3(xz.x, y, xz.y) + dir * 0.9 * end;
        p.xz += uWind * 0.22 * (y - ${H.toFixed(1)} * 0.5) * 0.0;
        vec2 dd = (p.xz - uDome.xy) / (uDome.z * 1.03);
        float dy = max(p.y + 0.3, 0.0) / (uDome.w * 1.03);
        float inside = step(dot(dd, dd) + dy * dy, 1.0);
        vA = (1.0 - inside) * smoothstep(0.0, 1.2, y) * smoothstep(${H.toFixed(1)}, ${(H - 4).toFixed(1)}, y) * (0.45 + 0.55 * end);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = inside > 0.5 ? vec4(0.0, 0.0, 2.0, 1.0) : projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec4 uDomeScreen; uniform float uNight; uniform float uFlash; uniform float uOpacity;
      varying float vA;
      ${DOME_MASK_GLSL}
      void main() {
        vec3 c = mix(vec3(0.78, 0.84, 0.92), vec3(0.42, 0.48, 0.6), uNight) + uFlash * 0.6;
        gl_FragColor = vec4(c, vA * uOpacity * w_domeMask());
      }`,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const rain = new THREE.LineSegments(rg, rainMat);
  rain.name = "world-rain";
  rain.frustumCulled = false;
  rain.renderOrder = 8;
  rain.visible = false;

  /* ---------------- snow ---------------- */
  const sg = new THREE.BufferGeometry();
  const ss = new Float32Array(SNOW_MAX * 4);
  for (let i = 0; i < SNOW_MAX; i++) ss.set([rand() * SPAN, rand() * SPAN, rand(), 0.6 + rand() * 0.8], i * 4);
  sg.setAttribute("aSeed", new THREE.BufferAttribute(ss, 4));
  sg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SNOW_MAX * 3), 3));
  const snowMat = new THREE.ShaderMaterial({
    uniforms: { uTime: u.uTime, uWind: u.uWind, uDome: u.uDome, uDomeScreen: u.uDomeScreen, uNight: u.uNight, uC: centre, uViewH: viewH },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed; uniform float uTime; uniform vec2 uWind; uniform vec4 uDome; uniform vec2 uC; uniform float uViewH;
      varying float vA;
      void main() {
        float y = fract(aSeed.z - uTime * 0.05 * aSeed.w) * ${H.toFixed(1)};
        vec2 xz = uC + mod(aSeed.xy + uWind * uTime * 0.25 - uC + ${(SPAN / 2).toFixed(1)}, ${SPAN.toFixed(1)}) - ${(SPAN / 2).toFixed(1)};
        float ph = aSeed.z * 40.0;
        vec3 p = vec3(xz.x + sin(uTime * 0.9 + ph) * 0.5, y, xz.y + cos(uTime * 0.7 + ph) * 0.4);
        vec2 dd = (p.xz - uDome.xy) / (uDome.z * 1.03);
        float dy = max(p.y + 0.3, 0.0) / (uDome.w * 1.03);
        float inside = step(dot(dd, dd) + dy * dy, 1.0);
        vA = (1.0 - inside) * smoothstep(0.0, 0.6, y) * smoothstep(${H.toFixed(1)}, ${(H - 4).toFixed(1)}, y);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = inside > 0.5 ? vec4(0.0, 0.0, 2.0, 1.0) : projectionMatrix * mv;
        float s = 0.11 * aSeed.w;
        float px = projectionMatrix[3][3] > 0.5 ? s * projectionMatrix[1][1] * uViewH * 0.5 : s * projectionMatrix[1][1] * uViewH * 0.5 / max(0.1, -mv.z);
        gl_PointSize = clamp(px, 1.0, 9.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec4 uDomeScreen; uniform float uNight;
      varying float vA;
      ${DOME_MASK_GLSL}
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.35, d) * vA * w_domeMask();
        if (a < 0.02) discard;
        gl_FragColor = vec4(mix(vec3(1.0), vec3(0.7, 0.75, 0.85), uNight), a * 0.95);
      }`,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const snow = new THREE.Points(sg, snowMat);
  snow.name = "world-snow";
  snow.frustumCulled = false;
  snow.renderOrder = 8;
  snow.visible = false;

  let rainMax = RAIN_MAX,
    snowMax = SNOW_MAX;
  let rainK = 0,
    snowK = 0;
  const apply = () => {
    const rn = Math.round(rainMax * rainK);
    rg.setDrawRange(0, rn * 2);
    rain.visible = rn > 0;
    rainMat.uniforms.uOpacity.value = 0.32 + 0.25 * rainK;
    const sn = Math.round(snowMax * snowK);
    sg.setDrawRange(0, sn);
    snow.visible = sn > 0;
  };

  return {
    rain,
    snow,
    set(r, s) {
      rainK = r;
      snowK = s;
      apply();
    },
    setMax(r, s) {
      rainMax = Math.min(RAIN_MAX, r);
      snowMax = Math.min(SNOW_MAX, s);
      apply();
    },
    follow(cx, cz, vh) {
      centre.value.set(cx, cz);
      viewH.value = vh;
    },
    dispose() {
      rg.dispose();
      sg.dispose();
      rainMat.dispose();
      snowMat.dispose();
    },
  };
}

import * as THREE from "three";
import { DOME_MASK_GLSL, NOISE_GLSL, rng, type DomeInfo, type WorldUniforms } from "./shared";

/**
 * Sky: one camera-centred sphere (gradient, sun disc + glow, moon, stars, high cloud deck, lightning
 * flash) drawn first, and a drifting layer of soft cloud billboards (one instanced draw) above the city.
 * Clouds never cover the dome on screen (uDomeScreen mask) so the stores stay visible.
 */
export type Sky = {
  sphere: THREE.Mesh;
  clouds: THREE.InstancedMesh;
  /** cloud count 0..max, darkness 0..1 */
  setClouds: (count: number, dark: number) => void;
  /** per render: keep the sphere on the camera */
  follow: (camera: THREE.Camera) => void;
  dispose: () => void;
};

const SKY_R = 170;

export function buildSky(dome: DomeInfo, u: WorldUniforms): Sky {
  const skyGeo = new THREE.SphereGeometry(SKY_R, 48, 24);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: { uTime: u.uTime, uNight: u.uNight, uCloud: u.uCloud, uFlash: u.uFlash, uZenith: u.uZenith, uHorizon: u.uHorizon, uSunDir: u.uSunDir, uWind: u.uWind },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uNight; uniform float uCloud; uniform float uFlash;
      uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec2 uWind;
      varying vec3 vDir;
      ${NOISE_GLSL}
      void main() {
        vec3 d = normalize(vDir);
        float y = d.y;
        vec3 col = mix(uHorizon, uZenith, pow(clamp(y, 0.0, 1.0), 0.6));
        col = mix(col, uHorizon * 0.92, smoothstep(0.0, -0.08, y));
        float day = 1.0 - uNight;
        // sun
        float sd = max(dot(d, uSunDir), 0.0);
        vec3 sunCol = mix(vec3(1.0, 0.55, 0.25), vec3(1.0, 0.95, 0.85), smoothstep(0.0, 0.35, uSunDir.y));
        col += sunCol * (pow(sd, 900.0) * 6.0 + pow(sd, 14.0) * 0.28) * (1.0 - uCloud * 0.85) * step(-0.05, uSunDir.y) * day;
        // moon + stars at night
        vec3 md = normalize(vec3(-uSunDir.x, abs(uSunDir.y) + 0.35, -uSunDir.z));
        float m = dot(d, md);
        col += vec3(0.85, 0.88, 1.0) * (smoothstep(0.99955, 0.9997, m) * 1.4 + pow(max(m, 0.0), 60.0) * 0.12) * uNight * (1.0 - uCloud * 0.7);
        if (y > 0.0) {
          vec2 sp = d.xz / (y + 0.35) * 140.0;
          vec2 c = floor(sp);
          float h = w_hash(c);
          float tw = 0.6 + 0.4 * sin(uTime * 2.0 + h * 40.0);
          float star = step(0.9965, h) * smoothstep(0.45, 0.0, length(fract(sp) - 0.5)) * tw;
          col += vec3(star) * uNight * (1.0 - uCloud) * smoothstep(0.0, 0.25, y);
          // high cloud deck
          vec2 cp = d.xz / (y + 0.12) * 1.4 + uTime * uWind * 0.004;
          float cl = smoothstep(0.62 - 0.45 * uCloud, 0.95, w_fbm(cp));
          vec3 cc = mix(mix(vec3(1.0), uHorizon, 0.25) * (1.0 - 0.45 * uCloud), vec3(0.08, 0.09, 0.12), uNight);
          col = mix(col, cc, cl * smoothstep(0.0, 0.2, y) * 0.9);
        }
        col += vec3(0.55, 0.6, 0.85) * uFlash * (0.6 + 0.4 * smoothstep(-0.1, 0.4, y));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const sphere = new THREE.Mesh(skyGeo, skyMat);
  sphere.name = "world-sky";
  sphere.renderOrder = -100;
  sphere.frustumCulled = false;

  /* ---------------- cloud billboards ---------------- */
  const MAX = 44;
  const rand = rng(4471);
  const quad = new THREE.PlaneGeometry(1, 1);
  const seeds = new Float32Array(MAX * 4);
  for (let i = 0; i < MAX; i++) {
    // world-anchored drift box around the dome, 240 wide; height 32..48; size 14..30
    seeds.set([rand() * 240, rand() * 240, 32 + rand() * 16, 14 + rand() * 16], i * 4);
  }
  quad.setAttribute("aCloud", new THREE.InstancedBufferAttribute(seeds, 4));
  const cloudMat = new THREE.ShaderMaterial({
    uniforms: { uTime: u.uTime, uNight: u.uNight, uCloud: u.uCloud, uFlash: u.uFlash, uHorizon: u.uHorizon, uWind: u.uWind, uDomeScreen: u.uDomeScreen, uDark: { value: 0 }, uC: { value: new THREE.Vector2(dome.cx, dome.cz) } },
    vertexShader: /* glsl */ `
      attribute vec4 aCloud; uniform float uTime; uniform vec2 uWind; uniform vec2 uC;
      varying vec2 vUv; varying float vSeed;
      void main() {
        vUv = uv; vSeed = aCloud.x * 0.137 + aCloud.y * 0.071;
        vec2 xz = mod(aCloud.xy + uWind * uTime * 0.35, 240.0) - 120.0 + uC;
        vec3 centre = vec3(xz.x, aCloud.z, xz.y);
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 p = centre + (right * position.x * 1.7 + up * position.y) * aCloud.w;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uNight; uniform float uFlash; uniform vec3 uHorizon; uniform float uDark; uniform float uTime;
      uniform vec4 uDomeScreen;
      varying vec2 vUv; varying float vSeed;
      ${NOISE_GLSL}
      ${DOME_MASK_GLSL}
      void main() {
        vec2 p = vUv - 0.5;
        float r = length(p * vec2(1.0, 1.5));
        float n = w_fbm(vUv * 3.2 + vSeed * 13.0 + uTime * 0.01);
        float a = smoothstep(0.5, 0.12, r + (n - 0.5) * 0.55);
        if (a < 0.01) discard;
        vec3 lit = mix(vec3(1.0, 0.99, 0.97), uHorizon, 0.15);
        vec3 shade = mix(vec3(0.62, 0.66, 0.72), vec3(0.3, 0.32, 0.36), uDark);
        vec3 col = mix(shade, lit * (1.0 - 0.55 * uDark), smoothstep(-0.25, 0.3, p.y + (n - 0.5) * 0.4));
        col = mix(col, vec3(0.06, 0.07, 0.1), uNight * 0.85);
        col += vec3(0.6, 0.65, 0.9) * uFlash;
        gl_FragColor = vec4(col, a * (0.82 + 0.15 * uDark) * w_domeMask());
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const clouds = new THREE.InstancedMesh(quad, cloudMat, MAX);
  clouds.name = "world-clouds";
  clouds.frustumCulled = false;
  clouds.renderOrder = 6;
  clouds.count = 8;

  return {
    sphere,
    clouds,
    setClouds(count, dark) {
      clouds.count = Math.max(0, Math.min(MAX, Math.round(count)));
      clouds.visible = clouds.count > 0;
      cloudMat.uniforms.uDark.value = dark;
    },
    follow(camera) {
      sphere.position.copy(camera.position);
      sphere.updateMatrixWorld();
    },
    dispose() {
      skyGeo.dispose();
      skyMat.dispose();
      quad.dispose();
      cloudMat.dispose();
      clouds.dispose();
    },
  };
}

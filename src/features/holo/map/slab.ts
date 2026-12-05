/**
 * C-2 — THE FLOATING SLAB: the district sits on a thick tile hanging in the dark (the brief's stacked-tile logo).
 * One mesh: four side faces with a crisp Outline rim along the top edge (screen-space AA, ~1.5 px), faint
 * Shadows grid lines running down the sides, fading into the void towards the bottom.
 */
import * as THREE from "three";
import { MAP_HALF } from "./district";
import { HOLO_COMMON } from "./shaders";
import { CITY_HEX } from "./palette";

export const SLAB_DEPTH = 220;

const VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FRAG = /* glsl */ `
${HOLO_COMMON}
uniform vec3 uOutline;
uniform vec3 uShadow;
uniform float uDepth;
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  float down = -vWorld.y / uDepth;                 // 0 top .. 1 bottom
  float fwY = fwidth(vWorld.y) + 1e-4;
  float rim = 1.0 - smoothstep(0.0, fwY * 1.6, -vWorld.y - fwY * 0.3);
  float glowRim = exp(-(-vWorld.y) / (fwY * 6.0)) * 0.25;
  // grid lines continue down the sides (every 40 m), strata every 55 m
  float u = vUv.x * ${(2 * MAP_HALF).toFixed(1)};
  float fu = fwidth(u) + 1e-4;
  float gl = 1.0 - min(abs(fract(u / 40.0 + 0.5) - 0.5) * 40.0 / (fu * 1.2), 1.0);
  float st = 1.0 - min(abs(fract(-vWorld.y / 55.0) - 0.5) * 55.0 / (fwY * 1.2), 1.0);
  float fade = pow(1.0 - clamp(down, 0.0, 1.0), 1.6);
  vec3 col = uShadow * (0.07 + 0.08 * fade) + uShadow * (gl * 0.2 + st * 0.1) * fade;
  col += uOutline * (rim * 0.85 + glowRim);
  float rv = clamp(uReveal * 1.6, 0.0, 1.0);
  col *= rv;
  float alpha = max(fade * 0.95, rim);
  gl_FragColor = vec4(col, alpha);
}
`;

export function createSlab(shared: Record<string, THREE.IUniform>): { mesh: THREE.Mesh; dispose: () => void } {
  const H = MAP_HALF;
  const D = SLAB_DEPTH;
  // four sides, outward facing; uv.x runs along the side (0..1)
  const P: number[] = [];
  const UV: number[] = [];
  const I: number[] = [];
  const corners: [number, number][] = [
    [-H, -H],
    [H, -H],
    [H, H],
    [-H, H],
  ];
  for (let i = 0; i < 4; i++) {
    const [ax, az] = corners[i];
    const [bx, bz] = corners[(i + 1) % 4];
    const b = P.length / 3;
    P.push(ax, 0, az, bx, 0, bz, bx, -D, bz, ax, -D, az);
    UV.push(0, 1, 1, 1, 1, 0, 0, 0);
    // corners go clockwise seen from above, so (a, b, b-down) faces outward
    I.push(b, b + 2, b + 1, b, b + 3, b + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(UV, 2));
  geo.setIndex(I);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      uOutline: { value: new THREE.Color(CITY_HEX.outline) },
      uShadow: { value: new THREE.Color(CITY_HEX.shadows) },
      uDepth: { value: D },
    },
    vertexShader: VERT,
    fragmentShader: FRAG.replace(/}\s*$/, "  #include <colorspace_fragment>\n}\n"),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "holo-city:slab";
  mesh.frustumCulled = false;
  mesh.renderOrder = 0.5;
  mesh.userData.collide = false;
  return {
    mesh,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

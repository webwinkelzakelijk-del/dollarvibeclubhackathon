/**
 * C-3 — the cutaway shell a room sits in, and the city veil around it.
 *
 *  - shell: ONE mesh (one draw call): the plinth (floor plate + slab sides) and the building's two back walls,
 *    cut at room height. Faces are Shadows-tinted, every face edge is a crisp Outline (cream) line drawn in the
 *    fragment shader (fwidth, px-constant), the cut is an Active-screen (teal) line. Built bottom-up with a scan
 *    line (uBuild) when the building opens, taken down top-down when it closes. Light from the upper left.
 *  - veil: ONE full-screen clip-space quad drawn after the city and before the shell: darkens the neighbourhood
 *    (Canvas tint, vignette around the room) and writes a depth just behind the room, so neighbours standing
 *    between the camera and the room never hide it.
 *
 * Palette only (brief p.8): Canvas #10151D, Outline #F4F1E9, Signs #F2C06B, Active #72C6BD, Shadows #566675.
 */
import * as THREE from "three";

export const PAL = {
  canvas: new THREE.Color("#10151D"),
  outline: new THREE.Color("#F4F1E9"),
  signs: new THREE.Color("#F2C06B"),
  active: new THREE.Color("#72C6BD"),
  shadows: new THREE.Color("#566675"),
};

/** draw order: after every city layer (terrain 0, roads 1, blocks 2-4, labels) */
export const RO_VEIL = 990;
export const RO_SHELL = 991;

const SHELL_VERT = /* glsl */ `
attribute vec2 aUv;      // 0..1 across the face (outline)
attribute vec2 aSize;    // face size in world units (outline + floor lines)
attribute float aShade;  // light from the upper left
attribute float aKind;   // 0 floor plate, 1 slab side, 2 wall (inner face), 3 wall top
varying vec2 vUv;
varying vec2 vSize;
varying float vShade;
varying float vKind;
varying float vY;
void main() {
  vUv = aUv; vSize = aSize; vShade = aShade; vKind = aKind; vY = position.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SHELL_FRAG = /* glsl */ `
uniform vec3 uCanvas; uniform vec3 uOutline; uniform vec3 uActive; uniform vec3 uShadows;
uniform float uBuild;   // 0..1 bottom-up reveal
uniform float uTop;     // world height of the walls above the floor
uniform float uBottom;  // world depth of the slab below the floor (positive)
uniform float uAlpha;
uniform float uFloorH;  // floor band height (lines on the walls)
varying vec2 vUv; varying vec2 vSize; varying float vShade; varying float vKind; varying float vY;
float line(float d, float w) { float f = fwidth(d); return 1.0 - smoothstep(f * (w - 0.5), f * (w + 0.5), d); }
void main() {
  float total = uTop + uBottom;
  float cut = -uBottom + uBuild * total;          // world y of the build line (floor = 0)
  if (vY > cut + 0.001) discard;
  // fills: dark, Shadows-tinted; the floor plate a lighter Canvas
  vec3 fill = vKind < 0.5 ? mix(uCanvas, uShadows, 0.22) : mix(uCanvas, uShadows, 0.18 + 0.34 * vShade);
  float a = vKind < 0.5 ? 0.96 : (vKind < 1.5 ? 0.97 : 0.94);
  // face outline in Outline (cream), px-constant
  vec2 e = min(vUv, 1.0 - vUv);
  float edge = max(line(e.x, 1.3), line(e.y, 1.3));
  // floor bands on the walls (faint Shadows lines every floor), and the floor plate's inner frame
  float band = 0.0;
  if (vKind > 1.5 && vKind < 2.5) { float yy = vUv.y * vSize.y; band = line(abs(mod(yy + uFloorH * 0.5, uFloorH) - uFloorH * 0.5), 1.0) * 0.5; }
  vec3 col = mix(fill, uShadows * 1.35, band);
  col = mix(col, uOutline, edge * 0.82);
  // the cut: a teal line where the build line crosses the walls, and on the wall tops
  float onCut = uBuild < 0.999 ? line(abs(vY - cut), 1.6) : 0.0;
  if (vKind > 2.5) onCut = max(onCut, 0.85);
  col = mix(col, uActive, onCut * 0.9);
  gl_FragColor = vec4(col, max(a, onCut) * uAlpha);
}`;

const VEIL_VERT = /* glsl */ `
uniform float uDepth;
varying vec2 vP;
void main() { vP = position.xy; gl_Position = vec4(position.xy, uDepth, 1.0); }`;

const VEIL_FRAG = /* glsl */ `
uniform vec3 uCanvas; uniform vec2 uCenter; uniform float uRadius; uniform float uAspect; uniform float uAmt;
uniform sampler2D uBack; uniform float uHasBack;
varying vec2 vP;
void main() {
  vec2 d = (vP - uCenter) * vec2(uAspect, 1.0);
  float r = length(d) / max(0.05, uRadius);
  float a = uAmt * mix(0.74, 0.93, smoothstep(0.6, 2.2, r));
  if (uHasBack > 0.5) {
    // settled inside a room: the city is a still, half-res backdrop captured once (the live city is not drawn)
    vec3 back = texture2D(uBack, vP * 0.5 + 0.5).rgb;
    gl_FragColor = vec4(mix(back, uCanvas, a), 1.0);
  } else gl_FragColor = vec4(uCanvas, a);
  #include <colorspace_fragment>
}`;

export type ShellDims = {
  /** side of the square plinth / shell (world) */
  side: number;
  /** wall height above the floor */
  top: number;
  /** slab depth below the floor */
  bottom: number;
  /** horizontal direction from the room centre to the BACK corner (unit, xz) */
  backX: number;
  backZ: number;
  floorH: number;
};

/** One mesh: floor plate, 4 slab sides, the 2 back walls (inner faces + tops). Local origin = floor centre. */
export function buildShellGeometry(d: ShellDims): THREE.BufferGeometry {
  const h = d.side / 2;
  const pos: number[] = [];
  const uv: number[] = [];
  const size: number[] = [];
  const shade: number[] = [];
  const kind: number[] = [];
  const quad = (a: number[], b: number[], c: number[], e: number[], k: number, sh: number, w: number, hh: number) => {
    // a b c e: corners in order (u,v) = (0,0) (1,0) (1,1) (0,1)
    const P = [a, b, c, a, c, e];
    const U = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]];
    for (let i = 0; i < 6; i++) {
      pos.push(P[i][0], P[i][1], P[i][2]);
      uv.push(U[i][0], U[i][1]);
      size.push(w, hh);
      shade.push(sh);
      kind.push(k);
    }
  };
  const B = -d.bottom;
  // corners (x, z), CCW
  const C = [
    [-h, -h],
    [h, -h],
    [h, h],
    [-h, h],
  ];
  // floor plate
  quad([C[0][0], 0, C[0][1]], [C[1][0], 0, C[1][1]], [C[2][0], 0, C[2][1]], [C[3][0], 0, C[3][1]], 0, 1, d.side, d.side);
  // light from the upper left: in the iso view the screen-left of a face is lit; approximate with a fixed
  // world light direction rotated to the back corner (left front face bright, right front face dark)
  const bx = d.backX;
  const bz = d.backZ;
  // screen-LEFT (horizontal) for a camera looking toward the back corner: right = view x up = (-bz, 0, bx)
  const lx = bz;
  const lz = -bx;
  for (let i = 0; i < 4; i++) {
    const p = C[i];
    const q = C[(i + 1) % 4];
    // outward normal of this side
    const mx = (p[0] + q[0]) / 2;
    const mz = (p[1] + q[1]) / 2;
    const nl = Math.hypot(mx, mz) || 1;
    const nx = mx / nl;
    const nz = mz / nl;
    const facesBack = nx * bx + nz * bz > 0; // this side is on the back (hidden behind the room)
    const lit = nx * lx + nz * lz > 0 ? 0.85 : 0.35; // faces screen-left = lit
    // slab side (outward)
    quad([p[0], B, p[1]], [q[0], B, q[1]], [q[0], 0, q[1]], [p[0], 0, p[1]], 1, lit, d.side, d.bottom);
    if (facesBack) {
      // back wall: inner face (facing the room / the camera), shade from the other side's light
      const litIn = nx * lx + nz * lz < 0 ? 0.8 : 0.3; // the inner face looks the other way
      quad([q[0], 0, q[1]], [p[0], 0, p[1]], [p[0], d.top, p[1]], [q[0], d.top, q[1]], 2, litIn, d.side, d.top);
      // wall top cap (thin strip, teal cut)
      const t = d.side * 0.035;
      quad([q[0], d.top, q[1]], [p[0], d.top, p[1]], [p[0] + nx * t, d.top, p[1] + nz * t], [q[0] + nx * t, d.top, q[1] + nz * t], 3, 1, d.side, t);
      // outer wall face (seen through the gap at the corners; also closes the silhouette)
      quad([p[0] + nx * t, 0, p[1] + nz * t], [q[0] + nx * t, 0, q[1] + nz * t], [q[0] + nx * t, d.top, q[1] + nz * t], [p[0] + nx * t, d.top, p[1] + nz * t], 2, 0.2, d.side, d.top);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aUv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("aSize", new THREE.Float32BufferAttribute(size, 2));
  g.setAttribute("aShade", new THREE.Float32BufferAttribute(shade, 1));
  g.setAttribute("aKind", new THREE.Float32BufferAttribute(kind, 1));
  g.computeBoundingSphere();
  return g;
}

export function makeShellMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: SHELL_VERT,
    fragmentShader: SHELL_FRAG,
    transparent: true,
    depthWrite: true,
    depthTest: true,
    side: THREE.DoubleSide,
    uniforms: {
      uCanvas: { value: PAL.canvas },
      uOutline: { value: PAL.outline },
      uActive: { value: PAL.active },
      uShadows: { value: PAL.shadows },
      uBuild: { value: 0 },
      uTop: { value: 10 },
      uBottom: { value: 1 },
      uAlpha: { value: 1 },
      uFloorH: { value: 4 },
    },
  });
}

export function makeVeil(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    vertexShader: VEIL_VERT,
    fragmentShader: VEIL_FRAG,
    transparent: true,
    depthTest: true,
    depthWrite: true,
    depthFunc: THREE.AlwaysDepth,
    uniforms: {
      uCanvas: { value: PAL.canvas },
      uCenter: { value: new THREE.Vector2() },
      uRadius: { value: 0.6 },
      uAspect: { value: 1 },
      uAmt: { value: 0 },
      uDepth: { value: 0.99 },
      uBack: { value: null },
      uHasBack: { value: 0 },
    },
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = RO_VEIL;
  mesh.name = "holo-room:veil";
  return mesh;
}

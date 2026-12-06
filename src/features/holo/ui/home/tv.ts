/**
 * H-TV HOME TV: a futuristic monitor of our own design (procedural three.js, brief palette) whose screen is the LIVE
 * city map. No second WebGL context and no copy: the map engine renders every frame exactly as usual (composer, bloom,
 * kinetic, clouds) into its own target and hands it to this presenter (engine.setPresenter), which draws the TV scene
 * to the same canvas with the same renderer and samples that target on the curved glass.
 *
 * The dive (progress 0..1, eased like Lenis; scroll / swipe / ENTER drive the target, reversible until committed):
 *   0.00-0.90  the camera pushes toward the glass (log-distance), the TV turns square to it, the frame centres
 *   0.55-0.97  CRT fades out: curvature flattens, scanlines / grille / vignette / reflections go to zero
 *   0.70-1.00  the glass quad morphs onto the viewport (NDC) and the content crop goes to identity
 *   1.00       the screen IS the canvas: texture(uMap, fragCoord / size), pixel for pixel; the host removes the
 *              presenter in the same frame (no cut: the next frame is the map drawn directly, same camera, same image)
 * Meanwhile the map camera sinks from far above C-8's cloud layer to just above it, so the push continues inside.
 *
 * Perf: ~11 draw calls on top of the map, all shader animation from one time value, zero per-frame allocations,
 * clamped dt + exponential easing. Disposed (and the presenter released) when the home goes.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** the subset of the map engine the TV needs (src/features/holo/map/engine.ts, HoloMapExtra) */
export type TvMap = {
  renderer: THREE.WebGLRenderer;
  setPresenter: (fn: ((renderer: THREE.WebGLRenderer, tex: THREE.Texture, dt: number, t: number) => void) | null) => void;
  setAnimating: (on: boolean) => void;
  aimCamera: (x: number, z: number, dist: number, heading: number, instant?: boolean) => void;
  requestRender: () => void;
};

export type HomeTv = {
  /** viewport in CSS px + where the TV sits (fraction of the viewport) */
  setSize: (w: number, h: number, focus: { x: number; y: number }) => void;
  /** pointer in -1..1 (x right, y up) */
  setPointer: (x: number, y: number) => void;
  /** dive target 0..1 (eased toward every frame) */
  setTarget: (p: number) => void;
  target: () => number;
  /** eased progress, read by the home DOM */
  progress: () => number;
  /** every frame: eased progress (no React) */
  onProgress: (cb: (p: number) => void) => void;
  /** the screen filled the viewport (eased progress reached 1 with the target at 1): called once, then frozen */
  onCommit: (cb: () => void) => void;
  /** CRT power-on (line -> open), resolves when on */
  powerOn: () => Promise<void>;
  /** stop presenting (the map draws to the canvas again) */
  release: () => void;
  dispose: () => void;
};

/** the map's above-the-clouds pose (C-8: layer 1500-1850 m, mist to ~2230 m; altitude = 0.83 x dist when far) */
export const TV_MAP_START_DIST = 4600;
export const TV_MAP_END_DIST = 3250;

const PAL = /* glsl */ `
const vec3 CANVAS = vec3(0.0627, 0.0824, 0.1137);
const vec3 CREAM = vec3(0.957, 0.945, 0.914);
const vec3 TEAL = vec3(0.447, 0.776, 0.741);
const vec3 GOLD = vec3(0.949, 0.753, 0.420);
const vec3 SHADOW = vec3(0.337, 0.400, 0.459);
`;

// ---------------------------------------------------------------- casing (body, back housing, frame, stand)
const CASE_VERT = /* glsl */ `
attribute float aPart; // 0 body, 1 frame, 2 back housing, 3 stand
varying vec3 vN;
varying vec3 vW;
varying vec3 vL;
varying float vPart;
void main() {
  vL = position;
  vPart = aPart;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const CASE_FRAG = /* glsl */ `
${PAL}
uniform float uFade;
uniform float uGlow;   // screen light on the frame (0..1)
uniform vec2 uScreenHalf;
uniform float uScreenZ;
uniform float uScreenY;
varying vec3 vN;
varying vec3 vW;
varying vec3 vL;
varying float vPart;
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  // light from the upper left (brief), palette-only shading: Canvas -> a Shadows lift
  float lam = clamp(dot(N, normalize(vec3(-0.55, 0.75, 0.45))) * 0.5 + 0.5, 0.0, 1.0);
  vec3 col = mix(CANVAS * 0.62, mix(CANVAS, SHADOW, 0.2), lam * lam);
  // side vents on the body + back housing (fine horizontal grooves on the faces that look sideways)
  float side = step(0.8, abs(N.x));
  float vent = side * step(vPart, 2.5) * step(abs(vL.z + 0.2), 0.32);
  float groove = 1.0 - smoothstep(0.0, fwidth(vL.y * 22.0) * 1.5, abs(fract(vL.y * 22.0) - 0.5) - 0.32);
  col = mix(col, CANVAS * 0.5, vent * groove * step(abs(vL.y), 0.7) * 0.8);
  // the screen's light spills onto the inside of the frame (teal, gentle)
  vec2 q = abs(vL.xy - vec2(0.0, uScreenY)) - uScreenHalf;
  float dEdge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  float spill = exp(-max(dEdge, 0.0) * 9.0) * step(uScreenZ - 0.2, vL.z) * step(vPart, 1.5) * step(0.5, vPart);
  col += TEAL * spill * 0.16 * uGlow;
  // fresnel rim (teal, low) so the silhouette reads on the dark stage
  float fr = pow(1.0 - abs(dot(V, N)), 3.0);
  col += TEAL * fr * 0.07 + CREAM * fr * 0.02;
  gl_FragColor = vec4(col * uFade, 1.0);
}
`;

// ---------------------------------------------------------------- the glass: live map + CRT
const SCREEN_VERT = /* glsl */ `
uniform float uFill;   // 0 = on the TV, 1 = the viewport
uniform float uBulge;  // glass curvature (local z), flattens with the dive
uniform vec2 uHalf;
varying vec2 vUv;
varying vec3 vW;
void main() {
  vUv = uv;
  vec2 c = position.xy / uHalf;
  vec3 p = position;
  p.z += uBulge * (1.0 - 0.55 * dot(c * c, vec2(1.0)));
  vec4 w = modelMatrix * vec4(p, 1.0);
  vW = w.xyz;
  vec4 clip = projectionMatrix * viewMatrix * w;
  // morph onto the viewport in NDC (the mesh is subdivided, so the affine interpolation is invisible)
  vec2 ndc = clip.xy / clip.w;
  float z = clip.z / clip.w;
  ndc = mix(ndc, uv * 2.0 - 1.0, uFill);
  z = mix(z, -0.999, uFill);
  gl_Position = vec4(ndc, z, 1.0);
}
`;
const SCREEN_FRAG = /* glsl */ `
${PAL}
uniform sampler2D uMap;
uniform float uCrt;     // 1 = full CRT look, 0 = the plain map image
uniform float uFill;
uniform vec2 uCrop;     // content uv scale (cover-crop of the viewport-aspect image into the glass)
uniform float uOn;      // power-on 0..1
uniform float uTime;
uniform float uMotion;
uniform float uDpr;
uniform float uFade;
uniform float uAspect;  // glass aspect (w / h)
uniform float uEncode;  // the map image is linear (tiers 0-1, no composer): apply the sRGB transfer here
varying vec2 vUv;
vec3 toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
varying vec3 vW;
float sdRound(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() {
  vec2 cc = vUv - 0.5;
  vec2 asp = vec2(uAspect, 1.0);
  float r2 = dot(cc * asp, cc * asp) / dot(asp, asp) * 4.0;
  // barrel (the picture bulges with the glass) — zero once flat
  vec2 d = cc * (1.0 + 0.085 * uCrt * r2);
  // power on: a line, then it opens vertically
  float sx = max(0.002, smoothstep(0.0, 0.3, uOn));
  float sy = max(0.004, smoothstep(0.3, 0.85, uOn));
  vec2 p = d / vec2(sx, sy);
  vec2 suv = p + 0.5;
  vec2 cuv = (suv - 0.5) * uCrop + 0.5;
  // RGB fringe toward the rim (CRT), zero once flat
  vec2 fr = cc * (0.0015 + 0.004 * r2) * uCrt;
  vec3 img = texture2D(uMap, cuv).rgb;
  if (uCrt > 0.001) img = vec3(texture2D(uMap, cuv + fr).r, img.g, texture2D(uMap, cuv - fr).b);
  if (uEncode > 0.5) img = toSrgb(img);
  // rounded picture edge inside the glass (the image never shows its rectangle on the TV)
  vec2 hp = vec2(0.5 * uAspect, 0.5);
  float rad = 0.06 * uCrt;
  float sd = sdRound(p * asp, hp, rad);
  float inside = 1.0 - smoothstep(-0.004, 0.004, sd);
  inside = mix(inside, 1.0, uFill);
  // scanlines (fixed count: they grow as you approach, like a real tube), aperture grille, vignette, flicker
  float rows = 150.0;
  float row = fract(suv.y * rows);
  float aa = clamp(fwidth(suv.y * rows) * 1.2, 0.0, 1.0);
  float scan = mix(0.78 + 0.3 * sin(row * 3.14159265), 0.93, aa);
  vec3 col = img;
  col *= mix(1.0, scan, uCrt);
  float m = mod(floor(gl_FragCoord.x / max(1.0, uDpr)), 3.0);
  vec3 grille = m < 1.0 ? vec3(1.06, 0.96, 0.96) : (m < 2.0 ? vec3(0.96, 1.06, 0.96) : vec3(0.96, 0.96, 1.06));
  col *= mix(vec3(1.0), grille, uCrt * 0.8);
  float vig = 1.0 - 0.5 * pow(clamp(length(cc * vec2(1.0, 1.1)) * 1.3, 0.0, 1.0), 2.6);
  col *= mix(1.0, vig, uCrt);
  col *= 1.0 + uMotion * uCrt * (0.01 * sin(uTime * 59.0) + 0.008 * sin(uTime * 7.3));
  // phosphor floor: the dark glass is never pure black on a lit tube (teal-tinted)
  col = max(col, mix(CANVAS * 0.35, TEAL * 0.05, 0.5) * uCrt);
  // a slow signal line rolling down (motion only)
  float ly = 1.15 - fract(uTime / 5.2) * 1.3;
  float dy = suv.y - ly;
  col += TEAL * (exp(-dy * dy * 90000.0) * 0.18 + step(0.0, dy) * exp(-dy * 14.0) * 0.03) * uMotion * uCrt;
  // power-on flash (cream phosphor, never pure white)
  float white = 1.0 - smoothstep(0.3, 1.0, uOn);
  col = mix(col, mix(CREAM, TEAL, 0.25), white * step(0.001, uOn));
  // glass: dark when off, a soft reflection band from the upper left, a cream sheen at the top edge
  vec3 off = CANVAS * 0.42 + 0.012 * (1.0 - length(cc));
  col = mix(off, col, inside * step(0.001, uOn));
  float band = smoothstep(0.16, 0.0, abs((vUv.x * 0.55 + (1.0 - vUv.y)) - 0.42)) * 0.045;
  float sheen = smoothstep(0.82, 1.0, vUv.y) * 0.03;
  col += (CREAM * (band + sheen)) * uCrt;
  // the glass edge darkens into the frame
  vec2 e = min(vUv, 1.0 - vUv) * vec2(uAspect, 1.0);
  float edge = smoothstep(0.0, 0.035, min(e.x, e.y));
  col *= mix(1.0, mix(0.35, 1.0, edge), uCrt);
  gl_FragColor = vec4(col * mix(uFade, 1.0, uFill), 1.0);
}
`;

// ---------------------------------------------------------------- small emissive bits (strip, LED, glow, badge)
const BIT_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const STRIP_FRAG = /* glsl */ `
${PAL}
uniform float uTime;
uniform float uFade;
uniform float uOn;
varying vec2 vUv;
void main() {
  // a teal status strip: 24 segments, a bright run sweeping right, the rest dim
  float seg = floor(vUv.x * 24.0);
  float gap = step(0.12, fract(vUv.x * 24.0));
  float head = fract(uTime * 0.35) * 30.0 - 3.0;
  float run = smoothstep(4.0, 0.0, head - seg) * step(seg, head);
  float lvl = (0.22 + 0.78 * run) * gap * uOn;
  gl_FragColor = vec4(TEAL * lvl * uFade, 1.0);
}
`;
const LED_FRAG = /* glsl */ `
${PAL}
uniform float uTime;
uniform float uFade;
uniform float uOn;
uniform float uGlowQuad;
varying vec2 vUv;
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float pulse = 0.75 + 0.25 * sin(uTime * 2.4);
  float a;
  if (uGlowQuad > 0.5) a = exp(-r * r * 5.0) * 0.3 * pulse;
  else a = 1.0 - smoothstep(0.75, 1.0, r);
  vec3 c = GOLD * a * mix(0.35, pulse, uOn);
  gl_FragColor = vec4(c * uFade, 1.0);
}
`;
const BADGE_FRAG = /* glsl */ `
uniform sampler2D uTex;
uniform float uFade;
varying vec2 vUv;
void main() { vec4 t = texture2D(uTex, vUv); gl_FragColor = vec4(t.rgb * t.a * uFade, 1.0); }
`;
// the stage floor under the floating TV: Shadows grid + rings, the screen's teal pool, the TV's soft shadow
const FLOOR_VERT = /* glsl */ `
varying vec2 vP;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }
`;
const FLOOR_FRAG = /* glsl */ `
${PAL}
uniform float uTime;
uniform float uFade;
uniform float uOn;
varying vec2 vP;
void main() {
  float r = length(vP * vec2(1.0, 1.35));
  float rr = r / 0.7;
  float ring = 1.0 - min(abs(fract(rr - 0.5) - 0.5) / max(fwidth(rr), 1e-4), 1.0);
  vec2 gp = vP / 0.5;
  vec2 gg = abs(fract(gp - 0.5) - 0.5) / max(fwidth(gp), vec2(1e-4));
  float grid = 1.0 - min(min(gg.x, gg.y), 1.0);
  float fade = 1.0 - smoothstep(1.5, 7.5, r);
  float pool = exp(-pow(length((vP - vec2(0.0, 0.9)) * vec2(0.6, 1.0)), 2.0) * 0.9) * uOn;
  float ang = atan(vP.y, vP.x) / 6.2831853 + 0.5;
  float sweep = pow(fract(ang - uTime * 0.04), 30.0) * smoothstep(0.8, 2.6, r) * 0.5;
  vec3 col = SHADOW * grid * 0.13 + SHADOW * ring * 0.22 + TEAL * pool * 0.16 + TEAL * sweep * 0.16;
  gl_FragColor = vec4(col * fade * uFade, 1.0);
}
`;
const DUST_VERT = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime;
uniform float uDpr;
varying float vA;
varying float vGold;
void main() {
  vec3 p = position;
  p.y += mod(aSeed.x + uTime * (0.05 + aSeed.y * 0.08), 4.2) - 1.6;
  p.x += sin(uTime * 0.3 + aSeed.z * 6.28) * 0.15;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = (1.4 + aSeed.w * 2.0) * uDpr * clamp(8.0 / -mv.z, 0.5, 2.5);
  vA = 0.35 + 0.65 * fract(aSeed.z * 13.1);
  vGold = step(0.86, aSeed.w);
}
`;
const DUST_FRAG = /* glsl */ `
${PAL}
uniform float uFade;
varying float vA;
varying float vGold;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.1, d) * vA * 0.55;
  gl_FragColor = vec4(mix(TEAL, GOLD, vGold) * a * uFade, 1.0);
}
`;

/** a rectangle with cut (chamfered) corners, centred */
function chamferRect(w: number, h: number, c: number, cx = 0, cy = 0): THREE.Shape {
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const y0 = cy - h / 2;
  const y1 = cy + h / 2;
  const s = new THREE.Shape();
  s.moveTo(x0 + c, y0);
  s.lineTo(x1 - c, y0);
  s.lineTo(x1, y0 + c);
  s.lineTo(x1, y1 - c);
  s.lineTo(x1 - c, y1);
  s.lineTo(x0 + c, y1);
  s.lineTo(x0, y1 - c);
  s.lineTo(x0, y0 + c);
  s.closePath();
  return s;
}
function chamferPath(w: number, h: number, c: number, cx = 0, cy = 0): THREE.Path {
  const p = new THREE.Path();
  const pts = chamferRect(w, h, c, cx, cy).getPoints();
  // holes wind the other way
  p.setFromPoints(pts.slice().reverse());
  return p;
}
function tagPart(g: THREE.BufferGeometry, part: number) {
  const n = g.index ? g.toNonIndexed() : g;
  if (n !== g) g.dispose();
  n.setAttribute("aPart", new THREE.BufferAttribute(new Float32Array(n.attributes.position.count).fill(part), 1));
  return n;
}
function extrude(shape: THREE.Shape, z0: number, depth: number, part: number) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, z0);
  return tagPart(g, part);
}
function box(w: number, h: number, d: number, x: number, y: number, z: number, part: number) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return tagPart(g, part);
}

function badgeTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 96;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, c.width, c.height);
  // chamfered plate outline (cream hairline) + gold square + mono wordmark
  g.strokeStyle = "rgba(244,241,233,0.55)";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(14, 6);
  g.lineTo(506, 6);
  g.lineTo(506, 74);
  g.lineTo(486, 90);
  g.lineTo(6, 90);
  g.lineTo(6, 22);
  g.closePath();
  g.stroke();
  g.fillStyle = "#F2C06B";
  g.fillRect(30, 34, 26, 26);
  g.fillStyle = "#F4F1E9";
  g.font = "700 44px ui-monospace, 'JetBrains Mono', Menlo, Consolas, monospace";
  g.textBaseline = "middle";
  g.fillText("VIBE TRIBE", 78, 50);
  g.fillStyle = "rgba(114,198,189,0.9)";
  g.font = "600 18px ui-monospace, Menlo, Consolas, monospace";
  g.fillText("VT-01", 420, 52);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

export function createHomeTv(map: TvMap, opts: { reducedMotion: boolean; lowPower: boolean }): HomeTv {
  const reduce = opts.reducedMotion;
  const renderer = map.renderer;
  const disposables: { dispose: () => void }[] = [];
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x10151d);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 100);
  const time = { value: 0 };
  const fade = { value: 0 };
  const on = { value: 0 };
  const motion = { value: reduce ? 0 : 1 };
  const dprU = { value: renderer.getPixelRatio() };

  // ---------------- dimensions (world units): 16:10 glass, frame with a deeper chin for the badge / strip / LED
  const SW = 2.84;
  const SH = 1.775;
  const SCY = 0.12; // glass centre y
  const OW = 3.42;
  const OH = 2.38;
  const FRONT = 0.5; // body front face
  const FRAME_D = 0.13;
  const GLASS_Z = FRONT + 0.06;
  const GLASS_ASPECT = SW / SH;

  const tv = new THREE.Group(); // floats + parallax
  scene.add(tv);

  // casing: body, frame (with the glass opening), back housing (the tube), neck + foot, side fins
  {
    const parts = [
      extrude(chamferRect(OW, OH, 0.24), -FRONT, FRONT * 2, 0),
      (() => {
        const s = chamferRect(OW + 0.04, OH + 0.04, 0.25);
        s.holes.push(chamferPath(SW + 0.02, SH + 0.02, 0.09, 0, SCY));
        return extrude(s, FRONT, FRAME_D, 1);
      })(),
      extrude(chamferRect(2.5, 1.7, 0.34, 0, 0.04), -FRONT - 0.62, 0.62, 2),
      extrude(chamferRect(1.5, 1.0, 0.26, 0, 0.04), -FRONT - 0.92, 0.3, 2),
      box(0.56, 0.26, 0.5, 0, -OH / 2 - 0.13, -0.1, 3),
    ];
    // foot plate (a flat chamfered slab, laid on its back)
    const foot = new THREE.ExtrudeGeometry(chamferRect(1.9, 0.95, 0.18), { depth: 0.08, bevelEnabled: false, curveSegments: 1 });
    foot.rotateX(-Math.PI / 2);
    foot.translate(0, -OH / 2 - 0.34, -0.1);
    parts.push(tagPart(foot, 3));
    // side fins (thin chamfered plates on the body's flanks)
    parts.push(box(0.06, 1.2, 0.62, OW / 2 + 0.03, 0.05, -0.05, 3), box(0.06, 1.2, 0.62, -OW / 2 - 0.03, 0.05, -0.05, 3));
    for (const p of parts) {
      if (p.groups) p.clearGroups();
      // keep only the attributes all parts share
      for (const k of Object.keys(p.attributes)) if (k !== "position" && k !== "normal" && k !== "aPart") p.deleteAttribute(k);
    }
    const geo = mergeGeometries(parts, false)!;
    for (const p of parts) p.dispose();
    const mat = new THREE.ShaderMaterial({
      vertexShader: CASE_VERT,
      fragmentShader: CASE_FRAG,
      uniforms: { uFade: fade, uGlow: on, uScreenHalf: { value: new THREE.Vector2(SW / 2, SH / 2) }, uScreenZ: { value: GLASS_Z }, uScreenY: { value: SCY } },
      // faces sit a hair behind their edge lines
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    disposables.push(geo, mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 1;
    tv.add(mesh);
    // cream edge lines on the hard edges (one LineSegments)
    const edges = new THREE.EdgesGeometry(geo, 24);
    const lm = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `uniform float uFade; void main(){ gl_FragColor = vec4(vec3(0.957,0.945,0.914) * 0.62 * uFade, 1.0); }`,
      uniforms: { uFade: fade },
    });
    disposables.push(edges, lm);
    const lines = new THREE.LineSegments(edges, lm);
    lines.renderOrder = 2;
    tv.add(lines);
  }

  // antenna: two thin rods in a V + gold tips (one merged mesh, basic cream)
  {
    const rods: THREE.BufferGeometry[] = [];
    const rod = (x0: number, x1: number) => {
      const a = new THREE.Vector3(x0, OH / 2, -0.25);
      const b = new THREE.Vector3(x1, OH / 2 + 0.95, -0.42);
      const len = a.distanceTo(b);
      const g = new THREE.CylinderGeometry(0.014, 0.018, len, 6, 1, false);
      g.translate(0, len / 2, 0);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      g.applyQuaternion(q);
      g.translate(a.x, a.y, a.z);
      rods.push(g.toNonIndexed());
      const tip = new THREE.SphereGeometry(0.045, 8, 6);
      tip.translate(b.x, b.y, b.z);
      rods.push(tip.toNonIndexed());
    };
    rod(-0.32, -0.95);
    rod(0.32, 0.72);
    const hub = new THREE.CylinderGeometry(0.12, 0.16, 0.08, 8);
    hub.translate(0, OH / 2 + 0.04, -0.25);
    rods.push(hub.toNonIndexed());
    for (const r of rods) for (const k of Object.keys(r.attributes)) if (k !== "position") r.deleteAttribute(k);
    const geo = mergeGeometries(rods, false)!;
    for (const r of rods) r.dispose();
    const mat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `varying float vY; void main(){ vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: /* glsl */ `${PAL} uniform float uFade; varying float vY; void main(){ vec3 c = mix(CREAM * 0.55, GOLD, step(${(OH / 2 + 0.9).toFixed(3)}, vY)); gl_FragColor = vec4(c * uFade, 1.0); }`,
      uniforms: { uFade: fade },
    });
    disposables.push(geo, mat);
    tv.add(new THREE.Mesh(geo, mat));
  }

  // the glass (subdivided for the bulge + the viewport morph)
  const scr = {
    uMap: { value: null as THREE.Texture | null },
    uCrt: { value: 1 },
    uFill: { value: 0 },
    uBulge: { value: 0.07 },
    uHalf: { value: new THREE.Vector2(SW / 2, SH / 2) },
    uCrop: { value: new THREE.Vector2(1, 1) },
    uOn: on,
    uTime: time,
    uMotion: motion,
    uDpr: dprU,
    uFade: fade,
    uAspect: { value: GLASS_ASPECT },
    uEncode: { value: 0 },
  };
  const glassMat = new THREE.ShaderMaterial({ vertexShader: SCREEN_VERT, fragmentShader: SCREEN_FRAG, uniforms: scr });
  const glassGeo = new THREE.PlaneGeometry(SW, SH, 40, 25);
  disposables.push(glassMat, glassGeo);
  const glass = new THREE.Mesh(glassGeo, glassMat);
  glass.position.set(0, SCY, GLASS_Z);
  glass.renderOrder = 10;
  glass.frustumCulled = false;
  tv.add(glass);

  // chin: badge (left), status strip (centre), power LED + glow (right)
  const chinY = -OH / 2 + 0.2;
  const chinZ = FRONT + FRAME_D + 0.002;
  {
    const tex = badgeTexture();
    const mat = new THREE.ShaderMaterial({ vertexShader: BIT_VERT, fragmentShader: BADGE_FRAG, uniforms: { uTex: { value: tex }, uFade: fade }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const geo = new THREE.PlaneGeometry(0.86, 0.16);
    disposables.push(tex, mat, geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(-OW / 2 + 0.66, chinY, chinZ);
    m.renderOrder = 3;
    tv.add(m);
  }
  {
    const mat = new THREE.ShaderMaterial({ vertexShader: BIT_VERT, fragmentShader: STRIP_FRAG, uniforms: { uTime: time, uFade: fade, uOn: on } });
    const geo = new THREE.PlaneGeometry(1.0, 0.035);
    disposables.push(mat, geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(0.15, chinY, chinZ);
    tv.add(m);
  }
  {
    const mk = (glow: boolean) => new THREE.ShaderMaterial({ vertexShader: BIT_VERT, fragmentShader: LED_FRAG, uniforms: { uTime: time, uFade: fade, uOn: on, uGlowQuad: { value: glow ? 1 : 0 } }, transparent: glow, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: !glow });
    const led = mk(false);
    const glowM = mk(true);
    const g1 = new THREE.CircleGeometry(0.035, 16);
    const g2 = new THREE.PlaneGeometry(0.5, 0.5);
    disposables.push(led, glowM, g1, g2);
    const a = new THREE.Mesh(g1, led);
    a.position.set(OW / 2 - 0.34, chinY, chinZ);
    const b = new THREE.Mesh(g2, glowM);
    b.position.set(OW / 2 - 0.34, chinY, chinZ + 0.004);
    b.renderOrder = 4;
    tv.add(a, b);
  }

  // floor (additive) + dust
  {
    const geo = new THREE.PlaneGeometry(18, 18);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({ vertexShader: FLOOR_VERT, fragmentShader: FLOOR_FRAG, uniforms: { uTime: time, uFade: fade, uOn: on }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    disposables.push(geo, mat);
    const floor = new THREE.Mesh(geo, mat);
    floor.position.y = -OH / 2 - 0.95;
    floor.renderOrder = 0;
    scene.add(floor);
  }
  if (!opts.lowPower && !reduce) {
    const N = 160;
    const pos = new Float32Array(N * 3);
    const seed = new Float32Array(N * 4);
    let s = 97531;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < N; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 2.1 + rnd() * 2.6;
      pos.set([Math.cos(a) * r, 0, Math.sin(a) * r * 0.7 - 0.4], i * 3);
      seed.set([rnd() * 4.2, rnd(), rnd(), rnd()], i * 4);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 4));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 8);
    const mat = new THREE.ShaderMaterial({ vertexShader: DUST_VERT, fragmentShader: DUST_FRAG, uniforms: { uTime: time, uDpr: dprU, uFade: fade }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    disposables.push(geo, mat);
    const pts = new THREE.Points(geo, mat);
    pts.renderOrder = 5;
    scene.add(pts);
  }

  // ---------------- rig
  let W = 1;
  let H = 1;
  let focus = { x: 0.66, y: 0.5 };
  let d0 = 12;
  let d1 = 4;
  const ptr = { x: 0, y: 0, cx: 0, cy: 0 };
  let pT = 0; // target
  let pE = 0; // eased
  let committed = false;
  let released = false;
  let progressCb: ((p: number) => void) | null = null;
  let commitCb: (() => void) | null = null;
  let lastP = -1;
  const screenCentre = new THREE.Vector3(0, SCY, GLASS_Z);
  const sstep = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const inOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
  const fit = () => {
    const vf = THREE.MathUtils.degToRad(camera.fov) / 2;
    const aspect = W / H;
    const tall = aspect < 0.9;
    // idle: the TV (with antenna + foot, radius ~2.45) in the chosen part of the view
    const R = 2.45;
    const hf = Math.atan(Math.tan(vf) * aspect);
    d0 = (R / Math.sin(Math.min(vf, hf))) * (tall ? 0.95 : aspect < 1.25 ? 1.12 : 1.42);
    // end: the glass touches the viewport on one axis (contain); the morph opens the other axis
    const dh = SH / 2 / Math.tan(vf);
    const dw = SW / 2 / (Math.tan(vf) * aspect);
    d1 = Math.max(dh, dw) * 1.0;
  };

  // map camera: far above C-8's clouds; sinks a little with the dive (the push goes on inside the glass). Tall screens
  // see a cover-cropped band of a portrait render on the glass: pull back so the district reads the same size.
  let mapHeading = 0;
  let mapK = 1;
  let sized = false;
  const mapDist = (e: number) => Math.min(6200, (TV_MAP_START_DIST + (TV_MAP_END_DIST - TV_MAP_START_DIST) * e) * mapK);

  // ---------------- per frame (called by the map engine, inside its rAF, after it drew the map into `tex`)
  const present = (r: THREE.WebGLRenderer, tex: THREE.Texture, dt: number, t: number) => {
    time.value = t;
    if (!committed) {
      // Lenis-like: exponential approach, faster when far behind
      const k = 1 - Math.exp(-(reduce ? 60 : 5.2) * dt);
      pE += (pT - pE) * k;
      if (Math.abs(pT - pE) < 0.0004) pE = pT;
    }
    const p = pE;
    ptr.cx += (ptr.x - ptr.cx) * (1 - Math.exp(-4 * dt));
    ptr.cy += (ptr.y - ptr.cy) * (1 - Math.exp(-4 * dt));
    const free = 1 - sstep(0.0, 0.7, p); // idle motion fades out with the dive
    // TV pose: a slow float, a 3/4 turn toward the copy, pointer parallax
    const bob = reduce ? 0 : Math.sin(t * 0.7) * 0.06;
    tv.position.y = bob * free;
    const yawIdle = focus.x > 0.55 ? -0.32 : 0;
    tv.rotation.y = (yawIdle + (reduce ? 0 : Math.sin(t * 0.23) * 0.05) + ptr.cx * 0.16) * free;
    tv.rotation.x = (-0.04 - ptr.cy * 0.08 + (reduce ? 0 : Math.sin(t * 0.31) * 0.015)) * free;
    tv.rotation.z = (reduce ? 0 : Math.sin(t * 0.5) * 0.012) * free;
    tv.updateMatrixWorld();
    // camera: straight at the glass centre, log-distance push
    const e = inOut(Math.min(1, p / 0.9));
    const dist = Math.exp(Math.log(d0) + (Math.log(d1) - Math.log(d0)) * e);
    const elev = 0.1 * free; // a touch from above at rest
    camera.position.set(screenCentre.x + Math.sin(ptr.cx * 0.1) * dist * 0.2 * free, screenCentre.y + tv.position.y + Math.sin(elev) * dist, screenCentre.z + Math.cos(elev) * dist);
    camera.lookAt(screenCentre.x, screenCentre.y + tv.position.y, screenCentre.z);
    // frame placement: the TV's focus point drifts to the centre with the dive
    const fx = focus.x + (0.5 - focus.x) * sstep(0.0, 0.75, p);
    const fy = focus.y + (0.5 - focus.y) * sstep(0.0, 0.75, p);
    camera.setViewOffset(W, H, -(fx - 0.5) * W, -(fy - 0.5) * H, W, H);
    camera.updateProjectionMatrix();
    // glass
    const fill = sstep(0.7, 1.0, p);
    const crt = 1 - sstep(0.55, 0.97, p);
    scr.uFill.value = fill;
    scr.uCrt.value = crt;
    scr.uBulge.value = 0.07 * crt;
    const va = W / H;
    const ga = GLASS_ASPECT + (va - GLASS_ASPECT) * fill;
    scr.uAspect.value = ga;
    scr.uCrop.value.set(Math.min(1, ga / va), Math.min(1, va / ga));
    scr.uMap.value = tex;
    scr.uEncode.value = tex.userData.linear ? 1 : 0;
    glassMat.depthTest = fill < 0.001;
    dprU.value = r.getPixelRatio();
    // the map camera: far above the clouds, a slow drift of heading at rest, square again at the handover
    mapHeading = reduce ? 0 : Math.sin(t * 0.05) * 6 * free;
    map.aimCamera(0, 0, mapDist(e), mapHeading);
    // draw (the canvas, same renderer)
    r.setRenderTarget(null);
    r.render(scene, camera);
    if (p !== lastP) {
      lastP = p;
      progressCb?.(p);
    }
    if (!committed && pT >= 1 && p >= 0.9995) {
      committed = true;
      // the last drawn frame is the plain map image at full size; from the next frame the map draws itself
      commitCb?.();
    }
  };

  map.setPresenter(present);
  map.setAnimating(true);
  // start the map at the far pose at once (no visible flight behind the TV)
  map.aimCamera(0, 0, TV_MAP_START_DIST, 0, true);

  const release = () => {
    if (released) return;
    released = true;
    map.setPresenter(null);
    map.setAnimating(false);
    map.requestRender();
  };

  return {
    setSize(w, h, f) {
      W = Math.max(1, w);
      H = Math.max(1, h);
      focus = f;
      camera.aspect = W / H;
      mapK = Math.min(1.5, Math.max(1, Math.sqrt(1.25 / (W / H))));
      if (!sized) {
        sized = true;
        map.aimCamera(0, 0, mapDist(0), 0, true);
      }
      fit();
      camera.updateProjectionMatrix();
      map.requestRender();
    },
    setPointer(x, y) {
      ptr.x = Math.max(-1, Math.min(1, x));
      ptr.y = Math.max(-1, Math.min(1, y));
    },
    setTarget(p) {
      if (committed) return;
      pT = Math.max(0, Math.min(1, p));
      if (reduce) pE = pT;
    },
    target: () => pT,
    progress: () => pE,
    onProgress(cb) {
      progressCb = cb;
    },
    onCommit(cb) {
      commitCb = cb;
    },
    powerOn() {
      if (reduce) {
        fade.value = 1;
        on.value = 1;
        return Promise.resolve();
      }
      return new Promise<void>((resolve) => {
        // tiny tween without GSAP (runs in the map's frames)
        const t0 = performance.now();
        const step = () => {
          const k = Math.min(1, (performance.now() - t0) / 1100);
          fade.value = Math.min(1, k * 2.2);
          on.value = sstep(0.25, 1, k);
          if (k < 1 && !released) requestAnimationFrame(step);
          else resolve();
        };
        requestAnimationFrame(step);
      });
    },
    release,
    dispose() {
      release();
      for (const d of disposables) d.dispose();
    },
  };
}

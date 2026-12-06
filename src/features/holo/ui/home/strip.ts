/**
 * HOME 3 FILM STRIP: the whole home viewport is one curved CRT screen; inside it a ring of film frames (a cylinder
 * segment with sprocket-hole edges in Outline cream) turns around a vertical axis, gently tilted. Frame 0 is
 * THE DISTRICT: the LIVE map (seen from above the clouds) sampled straight from the map engine's frame; the other
 * frames show the brand rooms (their room art, drawn once into one atlas texture).
 *
 * No second WebGL context and no copy: the map engine renders its frame as usual into a target and hands it to this
 * presenter (engine.setPresenter, same renderer, same canvas), exactly like the old home TV did.
 *
 * Draw calls: 4 on top of the map (backdrop, film band, frames, CRT glass). Everything else is uniforms: the carousel
 * position (`offset`, in frames, continuous, wraps), the dive (0..1), the CRT. No per-frame allocations, clamped dt,
 * exponential easing.
 *
 * The dive into the active frame (progress 0..1, reversible until committed):
 *   0.00-0.90  the camera pushes square onto the active frame, the ring's tilt goes to zero, the rest of the strip fades
 *   0.50-0.97  the CRT flattens (curvature, bezel, scanlines, vignette go to zero)
 *   0.60-1.00  the frame's quad morphs onto the viewport (NDC) and its content crop goes to identity
 *   1.00       the frame IS the canvas: the map image pixel for pixel; the host removes the presenter in that frame
 * A brand frame crossfades from its room art to the live map while the map camera already flies toward that brand's
 * building; after the handover the host opens its room (blocks.focus).
 */
import * as THREE from "three";
import type { LiveRoom } from "@/lib/rooms";
import { buildRoom, specFor, type BuiltRoom } from "../../room/kit/build";

/** the subset of the map engine the strip needs (src/features/holo/map/engine.ts) */
export type StripMap = {
  renderer: THREE.WebGLRenderer;
  setPresenter: (fn: ((renderer: THREE.WebGLRenderer, tex: THREE.Texture, dt: number, t: number) => void) | null) => void;
  setAnimating: (on: boolean) => void;
  aimCamera: (x: number, z: number, dist: number, heading: number, instant?: boolean) => void;
  requestRender: () => void;
  cellToWorld?: (x: number, y: number) => { x: number; y: number; z: number };
};

export type StripItem =
  | { kind: "district"; key: string }
  | { kind: "room"; key: string; slug: string; name: string; category: string; demo: boolean; thumb: string; x: number; y: number; room?: LiveRoom };

export type HomeStrip = {
  /** viewport in CSS px; phone = the narrow swipe layout */
  setSize: (w: number, h: number, phone: boolean) => void;
  setPointer: (x: number, y: number) => void;
  /** the carousel position in frames (continuous; frame i is centred at offset i, wraps around) */
  state: { offset: number };
  /** dive target 0..1 (eased toward every frame) */
  setTarget: (p: number) => void;
  target: () => number;
  progress: () => number;
  /** which frame dives (an item index) */
  setDiveItem: (i: number) => void;
  onProgress: (cb: (p: number) => void) => void;
  onCommit: (cb: () => void) => void;
  /** the nearest frame changed (rounded offset, wrapped to 0..n-1) */
  onActive: (cb: (i: number) => void) => void;
  /** css px -> the item index under it (front side of the ring only), or -1 */
  pick: (x: number, y: number) => number;
  /** screen width of the front frame in css px (drag scale) */
  frameWidthPx: () => number;
  /** fade the strip in (the CRT is already on: the boot handed over to it) */
  powerOn: () => Promise<void>;
  release: () => void;
  dispose: () => void;
};

/**
 * the map's above-the-clouds pose (C-8: cloud layer 1500-1850 m, mist to ~2230 m). The dive lands at END: at the far
 * 34 deg tilt that is ~3.6 km up, clearly over the cloud layer, so the visitor sees the clouds drifting over the city.
 */
export const STRIP_MAP_START_DIST = 5400;
export const STRIP_MAP_END_DIST = 4400;
/** how far above a brand's building the map camera waits while a brand frame fills the screen */
const BRAND_DIST = 1100;

const PAL = /* glsl */ `
const vec3 CANVAS = vec3(0.0627, 0.0824, 0.1137);
const vec3 CREAM = vec3(0.957, 0.945, 0.914);
const vec3 TEAL = vec3(0.447, 0.776, 0.741);
const vec3 GOLD = vec3(0.949, 0.753, 0.420);
const vec3 SHADOW = vec3(0.337, 0.400, 0.459);
float sdRound(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
`;

/** shared vertex code: ring placement + the CRT barrel (in NDC, so straight lines bow like on a tube) */
const RING_GLSL = /* glsl */ `
uniform float uR;
uniform float uDT;       // radians per frame slot
uniform float uN;        // slots on the ring
uniform float uOffset;   // carousel position (frames)
uniform float uCurve;    // barrel strength (0 once flat)
uniform float uAspect;   // viewport w / h
vec2 barrel(vec2 ndc) {
  vec2 asp = vec2(uAspect, 1.0);
  float r2 = dot(ndc * asp, ndc * asp) / dot(asp, asp);
  return ndc * (1.0 - uCurve * r2);
}
float wrapSlot(float s) { float c = s - uOffset; return c - uN * floor(c / uN + 0.5); }
`;

// ---------------------------------------------------------------- backdrop (Canvas, a Shadows lift toward the floor)
const BG_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }
`;
const BG_FRAG = /* glsl */ `
${PAL}
uniform float uFade;
uniform float uFlat;
varying vec2 vUv;
void main() {
  vec3 col = mix(CANVAS * 0.82, mix(CANVAS, SHADOW, 0.34), smoothstep(0.75, 0.0, vUv.y));
  // a faint teal haze behind the strip's front
  float h = exp(-pow(length((vUv - vec2(0.5, 0.42)) * vec2(1.1, 2.4)), 2.0) * 2.2);
  col += TEAL * h * 0.045;
  gl_FragColor = vec4(col * uFade * (1.0 - uFlat * 0.6), 1.0);
}
`;

// ---------------------------------------------------------------- the film band (one ring, holes punched in the shader)
const BAND_VERT = /* glsl */ `
${RING_GLSL}
attribute vec2 aRing;    // x = angle (rad), y = 0..1 across the band
uniform float uBH;
varying float vS;        // position along the band in frame slots
varying float vY;        // world y on the band
void main() {
  float a = aRing.x;
  vec3 p = vec3(sin(a) * uR * 0.996, (aRing.y - 0.5) * uBH, cos(a) * uR * 0.996);
  vS = a / uDT + uOffset;
  vY = p.y;
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  clip.xy = barrel(clip.xy / clip.w) * clip.w;
  gl_Position = clip;
}
`;
const BAND_FRAG = /* glsl */ `
${PAL}
uniform float uFH;
uniform float uBH;
uniform float uDTw;      // world length of one slot along the band (R * dT)
uniform float uFade;
uniform float uOthers;
varying float vS;
varying float vY;
void main() {
  // sprocket rows between the frame edge and the band edge, 6 holes per frame
  float K = 6.0;
  float pitch = uDTw / K;
  float x = (fract(vS * K) - 0.5) * pitch;
  float y = abs(vY);
  float row0 = uFH * 0.5 + (uBH - uFH) * 0.5 * 0.5;
  vec2 q = vec2(x, y - row0);
  float hw = pitch * 0.27;
  float hh = (uBH - uFH) * 0.5 * 0.26;
  float d = sdRound(q, vec2(hw, hh), min(hw, hh) * 0.45);
  float aa = fwidth(d) * 1.2;
  if (d < -aa * 0.5) discard;
  vec3 film = CANVAS * (gl_FrontFacing ? 0.55 : 0.36);
  // cream hole edges, a fine cream hairline along both band edges
  float edge = 1.0 - smoothstep(0.0, aa * 2.0 + 0.004, abs(d));
  float rim = 1.0 - smoothstep(0.0, fwidth(y) * 1.5 + 0.002, abs(y - uBH * 0.5 + 0.012));
  vec3 col = film + CREAM * (edge * 0.62 + rim * 0.28) * (gl_FrontFacing ? 1.0 : 0.45);
  gl_FragColor = vec4(col * uFade * uOthers, 1.0);
}
`;

// ---------------------------------------------------------------- the frames (one merged mesh, a slot index per vertex)
const FRAME_VERT = /* glsl */ `
${RING_GLSL}
attribute vec3 aCell;    // x = item index (slot), y,z = uv in the frame
uniform float uFW;       // angular share of a slot the frame covers
uniform float uFH;
uniform float uDive;     // item that dives
uniform float uFill;
varying vec2 vUv;
varying float vSlot;
varying float vDist;
varying float vDiver;
void main() {
  float c = wrapSlot(aCell.x);
  float diver = 1.0 - step(0.5, abs(aCell.x - uDive));
  float a = (c + (aCell.y - 0.5) * uFW) * uDT;
  float grow = 1.0 + 0.07 * (1.0 - smoothstep(0.0, 1.0, abs(c)));
  vec3 p = vec3(sin(a) * uR, (aCell.z - 0.5) * uFH * grow, cos(a) * uR);
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  vec2 ndc = barrel(clip.xy / max(clip.w, 1e-3));
  float z = clip.z / max(clip.w, 1e-3);
  float f = uFill * diver;
  ndc = mix(ndc, aCell.yz * 2.0 - 1.0, f);
  z = mix(z, -0.999, f);
  gl_Position = vec4(ndc, z, 1.0);
  vUv = aCell.yz;
  vSlot = aCell.x;
  vDist = abs(c);
  vDiver = diver;
}
`;
const FRAME_FRAG = /* glsl */ `
${PAL}
uniform sampler2D uMap;
uniform sampler2D uAtlas;
uniform vec2 uGrid;      // atlas columns, rows
uniform vec2 uCrop;      // district content: cover-crop of the viewport-aspect map image into the frame
uniform float uEncode;   // the map image is linear (tiers 0-1): apply the sRGB transfer here
uniform float uFade;
uniform float uOthers;   // the rest of the strip during the dive
uniform float uFill;
uniform float uLive;     // brand frame -> live map crossfade (dive)
uniform float uFlat;
uniform float uFrameAspect;
uniform float uDistrict; // item index of the district frame (0), -1 if none
varying vec2 vUv;
varying float vSlot;
varying float vDist;
varying float vDiver;
vec3 toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
vec3 mapAt(vec2 uv) { vec3 m = texture2D(uMap, uv).rgb; return uEncode > 0.5 ? toSrgb(m) : m; }
void main() {
  float slot = floor(vSlot + 0.5);
  vec2 cuv = (vUv - 0.5) * uCrop + 0.5;
  vec3 col;
  float isDistrict = 1.0 - step(0.5, abs(slot - uDistrict));
  if (isDistrict > 0.5) {
    col = mapAt(cuv);
  } else {
    vec2 cell = vec2(mod(slot, uGrid.x), floor(slot / uGrid.x));
    vec2 auv = (cell + vec2(vUv.x, 1.0 - vUv.y)) / uGrid;
    col = texture2D(uAtlas, vec2(auv.x, 1.0 - auv.y)).rgb;
    float live = uLive * vDiver;
    if (live > 0.001) col = mix(col, mapAt(cuv), live);
  }
  // film frame: a hairline cream border, a soft inner shade (sharp + bright in front, dim to the sides)
  vec2 e = min(vUv, 1.0 - vUv) * vec2(uFrameAspect, 1.0);
  float ee = min(e.x, e.y);
  float border = (1.0 - smoothstep(0.0, fwidth(ee) * 1.5 + 0.0015, abs(ee - 0.006))) * (1.0 - uFill * vDiver);
  float shade = mix(0.78, 1.0, smoothstep(0.0, 0.06, ee));
  col *= mix(1.0, shade, 1.0 - uFlat);
  float dim = mix(1.0, 0.34, smoothstep(0.15, 2.2, vDist));
  col = mix(col, vec3(dot(col, vec3(0.299, 0.587, 0.114))) * 0.9, smoothstep(0.6, 3.0, vDist) * 0.55);
  col = col * dim + CREAM * border * 0.35 * dim;
  float vis = mix(uOthers, 1.0, vDiver) * uFade;
  gl_FragColor = vec4(col * vis, 1.0);
}
`;

// ---------------------------------------------------------------- the CRT glass over everything (premultiplied)
const GLASS_FRAG = /* glsl */ `
${PAL}
uniform vec2 uRes;       // device px
uniform float uDpr;
uniform float uInset;    // bezel inset, css px
uniform float uRadius;   // glass corner radius, css px
uniform float uTime;
uniform float uMotion;
uniform float uFlat;
uniform float uFade;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  float k = 1.0 - uFlat;
  if (k < 0.001) discard;
  vec2 px = gl_FragCoord.xy / uDpr;
  vec2 size = uRes / uDpr;
  vec2 cc = px / size - 0.5;
  vec2 asp = vec2(size.x / size.y, 1.0);
  float r2 = dot(cc * asp, cc * asp) / dot(asp, asp) * 4.0;
  // the glass edge bulges like the picture does
  vec2 d = cc * (1.0 + 0.03 * r2 * k) * size;
  float sd = sdRound(d, size * 0.5 - uInset * k, uRadius * k + 1.0);
  float inside = 1.0 - smoothstep(-0.75, 0.75, sd);
  // bezel: near black, a faint cream rim catching the light from the upper left
  float rim = exp(-abs(sd + 1.0) * 0.9) * (0.5 + 0.5 * clamp(-cc.x * 1.4 + cc.y * 1.6, 0.0, 1.0));
  vec3 bezel = CANVAS * 0.28 + CREAM * rim * 0.16;
  // inside: vignette, scanlines (fixed rows: fine at rest), a soft reflection band, grain
  float vig = 0.62 * pow(clamp(length(cc * vec2(1.0, 1.15)) * 1.32, 0.0, 1.0), 2.4);
  float rows = size.y / 3.0;
  float scan = 0.09 * (0.5 + 0.5 * sin(cc.y * rows * 6.2831853));
  float roll = fract(uTime / 6.5);
  float ly = cc.y + 0.5 - (1.1 - roll * 1.25);
  float line = (exp(-ly * ly * 9000.0) * 0.04 + step(0.0, -ly) * exp(ly * 16.0) * 0.012) * uMotion;
  float band = smoothstep(0.2, 0.0, abs((cc.x * 0.5 - cc.y) - 0.38)) * 0.03;
  float g = (hash(floor(px) + fract(uTime * 7.0) * 91.7) - 0.5) * 0.045 * (0.4 + 0.6 * uMotion);
  float aIn = clamp(vig + scan, 0.0, 1.0);
  vec3 addIn = TEAL * line + CREAM * (band + max(g, 0.0)) ;
  float darkG = max(-g, 0.0);
  vec3 c = mix(addIn, bezel, 1.0 - inside);
  float a = mix(clamp(aIn + darkG, 0.0, 1.0), 1.0, 1.0 - inside);
  // flatten: everything fades (premultiplied: rgb and alpha together)
  float f = k * mix(1.0, uFade, inside);
  gl_FragColor = vec4(c * f, a * f);
}
`;

/** one atlas cell per room: the room art on a dark stage with a fine Shadows grid and a small mono caption */
const CELL_W = 512;
const CELL_H = 352;

function drawCellBase(g: CanvasRenderingContext2D, x0: number, y0: number) {
  const grd = g.createRadialGradient(x0 + CELL_W / 2, y0 + CELL_H * 0.62, 10, x0 + CELL_W / 2, y0 + CELL_H * 0.55, CELL_W * 0.62);
  grd.addColorStop(0, "#1f2833");
  grd.addColorStop(1, "#0d1118");
  g.fillStyle = grd;
  g.fillRect(x0, y0, CELL_W, CELL_H);
  g.save();
  g.beginPath();
  g.rect(x0, y0, CELL_W, CELL_H);
  g.clip();
  g.strokeStyle = "rgba(86,102,117,0.22)";
  g.lineWidth = 1;
  for (let x = 16; x < CELL_W; x += 32) {
    g.beginPath();
    g.moveTo(x0 + x + 0.5, y0);
    g.lineTo(x0 + x + 0.5, y0 + CELL_H);
    g.stroke();
  }
  for (let y = 16; y < CELL_H; y += 32) {
    g.beginPath();
    g.moveTo(x0, y0 + y + 0.5);
    g.lineTo(x0 + CELL_W, y0 + y + 0.5);
    g.stroke();
  }
  g.restore();
}

function drawCell(g: CanvasRenderingContext2D, x0: number, y0: number, it: Extract<StripItem, { kind: "room" }>, idx: number, img: HTMLImageElement | null) {
  drawCellBase(g, x0, y0);
  // the pedestal glow under the room
  const ped = g.createRadialGradient(x0 + CELL_W / 2, y0 + CELL_H * 0.7, 4, x0 + CELL_W / 2, y0 + CELL_H * 0.7, 190);
  ped.addColorStop(0, "rgba(114,198,189,0.16)");
  ped.addColorStop(1, "rgba(114,198,189,0)");
  g.fillStyle = ped;
  g.fillRect(x0, y0, CELL_W, CELL_H);
  if (img && img.naturalWidth) {
    const s = Math.min((CELL_H * 0.92) / img.naturalHeight, (CELL_W * 0.8) / img.naturalWidth);
    const w = img.naturalWidth * s;
    const h = img.naturalHeight * s;
    g.drawImage(img, x0 + (CELL_W - w) / 2, y0 + (CELL_H - h) / 2 + 8, w, h);
  }
  drawCaption(g, x0, y0, it, idx);
}

function drawCaption(g: CanvasRenderingContext2D, x0: number, y0: number, it: Extract<StripItem, { kind: "room" }>, idx: number) {
  g.font = "600 15px ui-monospace, 'JetBrains Mono', Menlo, Consolas, monospace";
  g.textBaseline = "alphabetic";
  g.fillStyle = "rgba(244,241,233,0.62)";
  g.fillText(`${String(idx).padStart(3, "0")}  ${it.name.toUpperCase()}`.slice(0, 34), x0 + 20, y0 + CELL_H - 20);
  if (it.demo) {
    g.fillStyle = "rgba(242,192,107,0.9)";
    g.fillText("DEMO", x0 + CELL_W - 62, y0 + 32);
  }
}

export function createHomeStrip(map: StripMap, items: StripItem[], opts: { reducedMotion: boolean; lowPower: boolean }): HomeStrip {
  const reduce = opts.reducedMotion;
  const disposables: { dispose: () => void }[] = [];
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x10151d);
  const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 200);
  const n = Math.max(1, items.length);
  const districtIndex = items.findIndex((i) => i.kind === "district");

  // ---------------- ring dimensions (world units)
  const R = 4.2;
  const DT = (Math.PI * 2) / Math.max(n, 12);
  const FWS = 0.9; // a frame covers 90 % of its slot
  const FW = 2 * R * Math.sin((DT * FWS) / 2); // chord
  const FH = FW * 0.7;
  const BH = FH * 1.34;
  const FRAME_ASPECT = FW / FH;

  const time = { value: 0 };
  const fade = { value: 0 };
  const flat = { value: 0 };
  const others = { value: 1 };
  const ring = {
    uR: { value: R },
    uDT: { value: DT },
    uN: { value: n },
    uOffset: { value: 0 },
    uCurve: { value: 0.07 },
    uAspect: { value: 1 },
  };

  // ---------------- backdrop
  {
    const geo = new THREE.PlaneGeometry(2, 2);
    const mat = new THREE.ShaderMaterial({ vertexShader: BG_VERT, fragmentShader: BG_FRAG, uniforms: { uFade: fade, uFlat: flat }, depthWrite: false, depthTest: false });
    disposables.push(geo, mat);
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    m.renderOrder = -10;
    scene.add(m);
  }

  const group = new THREE.Group(); // the ring (tilt + roll)
  scene.add(group);

  // ---------------- the film band
  {
    const SEG = 240;
    const pos = new Float32Array((SEG + 1) * 2 * 3);
    const aRing = new Float32Array((SEG + 1) * 2 * 2);
    const idx: number[] = [];
    for (let i = 0; i <= SEG; i++) {
      const a = -Math.PI + (i / SEG) * Math.PI * 2;
      for (let j = 0; j < 2; j++) {
        const k = i * 2 + j;
        aRing[k * 2] = a;
        aRing[k * 2 + 1] = j;
      }
      if (i < SEG) {
        const a0 = i * 2;
        const b0 = (i + 1) * 2;
        idx.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aRing", new THREE.BufferAttribute(aRing, 2));
    geo.setIndex(idx);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), R * 1.5);
    const mat = new THREE.ShaderMaterial({
      vertexShader: BAND_VERT,
      fragmentShader: BAND_FRAG,
      uniforms: { ...ring, uBH: { value: BH }, uFH: { value: FH * 1.07 }, uDTw: { value: R * DT }, uFade: fade, uOthers: others },
      side: THREE.DoubleSide,
    });
    disposables.push(geo, mat);
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    m.renderOrder = 0;
    group.add(m);
  }

  // ---------------- the atlas (one texture: a cell per room)
  const cols = 4;
  const rows = Math.max(1, Math.ceil(n / cols));
  const atlasCanvas = document.createElement("canvas");
  atlasCanvas.width = CELL_W * cols;
  atlasCanvas.height = CELL_H * rows;
  const ag = atlasCanvas.getContext("2d")!;
  const atlas = new THREE.CanvasTexture(atlasCanvas);
  atlas.colorSpace = THREE.NoColorSpace;
  atlas.anisotropy = 4;
  atlas.generateMipmaps = true;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  disposables.push(atlas);
  const cellXY = (i: number) => [(i % cols) * CELL_W, Math.floor(i / cols) * CELL_H] as const;
  items.forEach((it, i) => {
    const [x, y] = cellXY(i);
    if (it.kind === "room") drawCell(ag, x, y, it, i, null);
    else drawCellBase(ag, x, y);
  });
  atlas.needsUpdate = true;
  let disposed = false;

  // ---------------- 3D room thumbnails: each brand's toon room (the kit the room view builds), rendered ONCE into a
  // small target from the room's iso angle and copied into its atlas cell. Lazy (front frames first, one room at a
  // time), the temporary room is disposed right after; the room art stays if anything throws.
  const thumbDone: boolean[] = items.map(() => false);
  const thumbTried: boolean[] = items.map((it) => it.kind !== "room" || !it.room);
  let thumbFails = 0;
  let thumbRT: THREE.WebGLRenderTarget | null = null;
  let thumbPx: Uint8Array | null = null;
  let thumbCur: { i: number; built: BuiltRoom; scene: THREE.Scene; at: number; ready: boolean } | null = null;
  let thumbsLeft = thumbTried.filter((t) => !t).length;
  const thumbCam = new THREE.PerspectiveCamera(7, CELL_W / CELL_H, 10, 400);
  {
    // the room view's iso pose in the room's own frame: 60 deg from vertical, looking at the back corner from +x +z
    const phi = THREE.MathUtils.degToRad(60);
    const hd = Math.PI / 4;
    const S = 7.9; // half the visible height (room units)
    const D = S / Math.tan(THREE.MathUtils.degToRad(7) / 2);
    const T = new THREE.Vector3(-0.8, 1.95, -0.8);
    thumbCam.position.set(T.x + Math.sin(hd) * Math.sin(phi) * D, T.y + Math.cos(phi) * D, T.z + Math.cos(hd) * Math.sin(phi) * D);
    thumbCam.lookAt(T);
    thumbCam.near = D - 40;
    thumbCam.far = D + 40;
    thumbCam.updateProjectionMatrix();
    thumbCam.updateMatrixWorld(true);
  }
  const thumbClear = new THREE.Color();
  const dropThumb = () => {
    if (!thumbCur) return;
    try {
      thumbCur.built.dispose();
    } catch {}
    thumbCur = null;
  };
  const stepThumbs = (r: THREE.WebGLRenderer) => {
    if (disposed || thumbFails >= 3 || (!thumbCur && thumbsLeft <= 0)) return;
    let i = -1;
    try {
      if (!thumbCur) {
        // the nearest frame to the front that has no 3D thumbnail yet
        let bestD = Infinity;
        for (let k = 0; k < n; k++) {
          if (thumbTried[k]) continue;
          let c = k - state.offset;
          c -= n * Math.floor(c / n + 0.5);
          if (Math.abs(c) < bestD) {
            bestD = Math.abs(c);
            i = k;
          }
        }
        if (i < 0) {
          thumbsLeft = 0;
          return;
        }
        thumbTried[i] = true;
        thumbsLeft--;
        const it = items[i] as Extract<StripItem, { kind: "room" }>;
        const spec = specFor(it.room ?? null, it.slug);
        const built = buildRoom(spec, 2);
        built.toon.uniforms.uGain.value = 1;
        built.glow.uniforms.uGain.value = 1;
        // the room view's key light, in this camera's frame
        const e = thumbCam.matrixWorld.elements;
        built.toon.uniforms.uL.value
          .set(0, 0.6, 0)
          .addScaledVector(new THREE.Vector3(e[0], e[1], e[2]), -0.55)
          .addScaledVector(new THREE.Vector3(e[4], e[5], e[6]), 0.45)
          .addScaledVector(new THREE.Vector3(e[8], e[9], e[10]), 0.35)
          .normalize();
        const sc = new THREE.Scene();
        sc.add(built.group);
        built.group.updateMatrixWorld(true);
        const cur = { i, built, scene: sc, at: performance.now(), ready: !spec.artUrl };
        thumbCur = cur;
        if (spec.artUrl) {
          // the room loads its wall art itself; this second request (cached) tells us when it is in
          const img = new Image();
          img.onload = img.onerror = () => {
            cur.ready = true;
            cur.at = performance.now();
            map.requestRender();
          };
          img.src = spec.artUrl;
        }
        return;
      }
      i = thumbCur.i;
      const age = performance.now() - thumbCur.at;
      if (!(thumbCur.ready ? age > 60 : age > 2500)) return;
      if (!thumbRT) {
        thumbRT = new THREE.WebGLRenderTarget(CELL_W, CELL_H, { depthBuffer: true });
        thumbRT.texture.colorSpace = THREE.SRGBColorSpace;
        thumbPx = new Uint8Array(CELL_W * CELL_H * 4);
      }
      const prevRT = r.getRenderTarget();
      const prevA = r.getClearAlpha();
      r.getClearColor(thumbClear);
      r.setRenderTarget(thumbRT);
      r.setClearColor(0x10151d, 1);
      r.clear(true, true, true);
      r.render(thumbCur.scene, thumbCam);
      r.readRenderTargetPixels(thumbRT, 0, 0, CELL_W, CELL_H, thumbPx!);
      r.setClearColor(thumbClear, prevA);
      r.setRenderTarget(prevRT);
      const id = ag.createImageData(CELL_W, CELL_H);
      const row = CELL_W * 4;
      for (let y = 0; y < CELL_H; y++) id.data.set(thumbPx!.subarray((CELL_H - 1 - y) * row, (CELL_H - y) * row), y * row);
      for (let k = 3; k < id.data.length; k += 4) id.data[k] = 255;
      const [x0, y0] = cellXY(i);
      ag.putImageData(id, x0, y0);
      drawCaption(ag, x0, y0, items[i] as Extract<StripItem, { kind: "room" }>, i);
      thumbDone[i] = true;
      atlas.needsUpdate = true;
      dropThumb();
      if (thumbsLeft <= 0) {
        thumbRT.dispose();
        thumbRT = null;
        thumbPx = null;
      }
    } catch (err) {
      thumbFails++;
      dropThumb();
      r.setRenderTarget(null);
      console.warn("[home strip] 3D room thumbnail failed, keeping the room art", i, err);
    }
  };
  disposables.push({
    dispose: () => {
      dropThumb();
      thumbRT?.dispose();
      thumbRT = null;
    },
  });
  {
    // the room art, once (all images, then one upload)
    const loads = items.map(
      (it) =>
        new Promise<HTMLImageElement | null>((resolve) => {
          if (it.kind !== "room" || !it.thumb) return resolve(null);
          const img = new Image();
          img.decoding = "async";
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = it.thumb;
        }),
    );
    void Promise.all(loads).then((imgs) => {
      if (disposed) return;
      items.forEach((it, i) => {
        if (it.kind !== "room" || !imgs[i] || thumbDone[i]) return;
        const [x, y] = cellXY(i);
        drawCell(ag, x, y, it, i, imgs[i]);
      });
      atlas.needsUpdate = true;
      map.requestRender();
    });
  }

  // ---------------- the frames (one merged mesh)
  const SX = 20;
  const SY = 8;
  const fr = {
    ...ring,
    uFW: { value: FWS },
    uFH: { value: FH },
    uDive: { value: 0 },
    uFill: { value: 0 },
    uMap: { value: null as THREE.Texture | null },
    uAtlas: { value: atlas },
    uGrid: { value: new THREE.Vector2(cols, rows) },
    uCrop: { value: new THREE.Vector2(1, 1) },
    uEncode: { value: 0 },
    uFade: fade,
    uOthers: others,
    uLive: { value: 0 },
    uFlat: flat,
    uFrameAspect: { value: FRAME_ASPECT },
    uDistrict: { value: districtIndex },
  };
  {
    const per = (SX + 1) * (SY + 1);
    const aCell = new Float32Array(n * per * 3);
    const pos = new Float32Array(n * per * 3);
    const idx: number[] = [];
    for (let f = 0; f < n; f++) {
      const base = f * per;
      for (let j = 0; j <= SY; j++)
        for (let i = 0; i <= SX; i++) {
          const k = base + j * (SX + 1) + i;
          aCell.set([f, i / SX, j / SY], k * 3);
        }
      for (let j = 0; j < SY; j++)
        for (let i = 0; i < SX; i++) {
          const a = base + j * (SX + 1) + i;
          const b = a + 1;
          const c = a + (SX + 1);
          const d = c + 1;
          // front faces point out of the ring (toward the camera on the near side)
          idx.push(a, b, c, b, d, c);
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aCell", new THREE.BufferAttribute(aCell, 3));
    geo.setIndex(idx);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), R * 1.5);
    const mat = new THREE.ShaderMaterial({ vertexShader: FRAME_VERT, fragmentShader: FRAME_FRAG, uniforms: fr, side: THREE.FrontSide });
    disposables.push(geo, mat);
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    m.renderOrder = 1;
    group.add(m);
  }

  // ---------------- the CRT glass (last, premultiplied blend)
  const glassU = {
    uRes: { value: new THREE.Vector2(1, 1) },
    uDpr: { value: 1 },
    uInset: { value: 12 },
    uRadius: { value: 30 },
    uTime: time,
    uMotion: { value: reduce ? 0 : 1 },
    uFlat: flat,
    uFade: fade,
  };
  {
    const geo = new THREE.PlaneGeometry(2, 2);
    const mat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `void main(){ gl_Position = vec4(position.xy, -1.0, 1.0); }`,
      fragmentShader: GLASS_FRAG,
      uniforms: glassU,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    disposables.push(geo, mat);
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    m.renderOrder = 100;
    scene.add(m);
  }

  // ---------------- rig
  let W = 1;
  let H = 1;
  let phone = false;
  let dRest = 9;
  let dFill = 3;
  let elev = 0.16;
  let focusY = 0.6;
  const state = { offset: 0 };
  const ptr = { x: 0, y: 0, cx: 0, cy: 0 };
  let pT = 0;
  let pE = 0;
  let diveItem = 0;
  let committed = false;
  let released = false;
  let progressCb: ((p: number) => void) | null = null;
  let commitCb: (() => void) | null = null;
  let activeCb: ((i: number) => void) | null = null;
  let lastP = -1;
  let lastActive = -1;
  let frameW = 300;
  const sstep = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const inOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
  const wrapIdx = (v: number) => ((Math.round(v) % n) + n) % n;

  const fit = () => {
    const vf = THREE.MathUtils.degToRad(camera.fov) / 2;
    const aspect = W / H;
    // rest: the front frame spans this share of the width (phone: a swipe carousel, the neighbours peek in)
    const share = phone ? 0.8 : aspect < 1.25 ? 0.46 : 0.32;
    dRest = FW / 2 / (Math.tan(vf) * aspect * share);
    // never taller than ~46 % of the height
    dRest = Math.max(dRest, FH / 2 / (Math.tan(vf) * 0.4));
    elev = phone ? 0.07 : 0.1;
    focusY = phone ? 0.52 : 0.62;
    // end: the frame touches the viewport on one axis (contain); the morph opens the other axis
    dFill = Math.max(FH / 2 / Math.tan(vf), FW / 2 / (Math.tan(vf) * aspect));
    frameW = (FW / (2 * dRest * Math.tan(vf) * aspect)) * W;
  };

  const tmpV = new THREE.Vector2();
  const tmpM = new THREE.Matrix4();
  let mapHeading = 0;
  let mapK = 1;
  let brandGoal: { x: number; z: number } | null = null;
  const diverRoom = () => {
    const it = items[diveItem];
    return it && it.kind === "room" ? it : null;
  };

  const present = (r: THREE.WebGLRenderer, tex: THREE.Texture, dt: number, t: number) => {
    time.value = t;
    if (pT < 0.02) stepThumbs(r);
    if (!committed) {
      const k = 1 - Math.exp(-(reduce ? 60 : 5.2) * dt);
      pE += (pT - pE) * k;
      if (Math.abs(pT - pE) < 0.0004) pE = pT;
    }
    const p = pE;
    ptr.cx += (ptr.x - ptr.cx) * (1 - Math.exp(-4 * dt));
    ptr.cy += (ptr.y - ptr.cy) * (1 - Math.exp(-4 * dt));
    const free = 1 - sstep(0.0, 0.6, p);
    const e = inOut(Math.min(1, p / 0.9));

    // carousel: during the dive the diving frame is pulled to the front
    ring.uOffset.value = state.offset;
    const act = wrapIdx(state.offset);
    if (act !== lastActive) {
      lastActive = act;
      activeCb?.(act);
    }

    // the ring: tilted and rolled at rest (like a strip hung in space), square to the camera in the dive
    const sway = reduce ? 0 : Math.sin(t * 0.21) * 0.012;
    group.rotation.set((0.05 - ptr.cy * 0.03) * free, ptr.cx * 0.05 * free, (phone ? -0.05 : -0.1) * free + sway * free);
    group.updateMatrixWorld();
    // camera: elevated in front of the ring, pushes log-distance onto the front frame
    const dist = Math.exp(Math.log(dRest) + (Math.log(dFill) - Math.log(dRest)) * e);
    const el = elev * (1 - e);
    camera.position.set(Math.sin(ptr.cx * 0.06) * dist * 0.12 * free, Math.sin(el) * (R + dist), R + dist * Math.cos(el));
    camera.lookAt(0, 0, R);
    // where the front frame sits on screen (drifts to the centre with the dive)
    const fy = focusY + (0.5 - focusY) * sstep(0.0, 0.7, p);
    camera.setViewOffset(W, H, 0, -(fy - 0.5) * H, W, H);
    camera.updateProjectionMatrix();

    // the dive
    const fill = sstep(0.6, 1.0, p);
    const fl = sstep(0.5, 0.97, p);
    flat.value = fl;
    others.value = 1 - sstep(0.12, 0.62, p);
    ring.uCurve.value = 0.07 * (1 - fl);
    fr.uFill.value = fill;
    fr.uDive.value = diveItem;
    const va = W / H;
    // district content: cover-crop the viewport-aspect image into the frame, identity once filled
    const ga = FRAME_ASPECT + (va - FRAME_ASPECT) * fill;
    fr.uCrop.value.set(Math.min(1, ga / va), Math.min(1, va / ga));
    fr.uMap.value = tex;
    fr.uEncode.value = tex.userData.linear ? 1 : 0;
    const room = diverRoom();
    fr.uLive.value = room ? sstep(0.4, 0.82, p) : 0;

    // the map camera: far above the clouds at rest (a slow heading drift); a brand dive flies toward its building
    mapHeading = reduce ? 0 : Math.sin(t * 0.05) * 6 * free;
    if (room && p > 0.02 && map.cellToWorld) {
      if (!brandGoal) {
        const w = map.cellToWorld(room.x, room.y);
        brandGoal = { x: w.x, z: w.z };
      }
      map.aimCamera(brandGoal.x * e, brandGoal.z * e, Math.exp(Math.log(STRIP_MAP_START_DIST * mapK) + (Math.log(BRAND_DIST) - Math.log(STRIP_MAP_START_DIST * mapK)) * e), 0);
    } else {
      brandGoal = null;
      map.aimCamera(0, 0, Math.min(6200, (STRIP_MAP_START_DIST + (STRIP_MAP_END_DIST - STRIP_MAP_START_DIST) * e) * mapK), mapHeading);
    }

    glassU.uDpr.value = r.getPixelRatio();
    r.getDrawingBufferSize(tmpV);
    glassU.uRes.value.set(tmpV.x, tmpV.y);
    r.setRenderTarget(null);
    r.render(scene, camera);
    if (p !== lastP) {
      lastP = p;
      progressCb?.(p);
    }
    if (!committed && pT >= 1 && p >= 0.9995) {
      committed = true;
      commitCb?.();
    }
  };

  map.setPresenter(present);
  map.setAnimating(true);
  map.aimCamera(0, 0, STRIP_MAP_START_DIST, 0, true);

  const release = () => {
    if (released) return;
    released = true;
    map.setPresenter(null);
    map.setAnimating(false);
    map.requestRender();
  };

  // picking: the front frames' corners through the same math as the shader (ring, camera, barrel)
  const corner = new THREE.Vector3();
  const pick = (sx: number, sy: number) => {
    const nx = (sx / W) * 2 - 1;
    const ny = 1 - (sy / H) * 2;
    tmpM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(group.matrixWorld);
    const curve = ring.uCurve.value;
    const asp = W / H;
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < n; i++) {
      let c = i - state.offset;
      c -= n * Math.floor(c / n + 0.5);
      if (Math.abs(c) > 3.5) continue;
      let x0 = Infinity;
      let x1 = -Infinity;
      let y0 = Infinity;
      let y1 = -Infinity;
      for (let k = 0; k < 4; k++) {
        const u = k & 1 ? 1 : 0;
        const v = k & 2 ? 1 : 0;
        const a = (c + (u - 0.5) * FWS) * DT;
        corner.set(Math.sin(a) * R, (v - 0.5) * FH, Math.cos(a) * R).applyMatrix4(tmpM);
        const r2 = (corner.x * corner.x * asp * asp + corner.y * corner.y) / (asp * asp + 1);
        const bx = corner.x * (1 - curve * r2);
        const by = corner.y * (1 - curve * r2);
        x0 = Math.min(x0, bx);
        x1 = Math.max(x1, bx);
        y0 = Math.min(y0, by);
        y1 = Math.max(y1, by);
      }
      if (nx >= x0 && nx <= x1 && ny >= y0 && ny <= y1 && Math.abs(c) < bestD) {
        bestD = Math.abs(c);
        best = i;
      }
    }
    return best;
  };

  return {
    setSize(w, h, ph) {
      W = Math.max(1, w);
      H = Math.max(1, h);
      phone = ph;
      camera.aspect = W / H;
      ring.uAspect.value = W / H;
      mapK = Math.min(1.5, Math.max(1, Math.sqrt(1.25 / (W / H))));
      glassU.uInset.value = phone ? 6 : 12;
      glassU.uRadius.value = phone ? 22 : 34;
      fit();
      camera.updateProjectionMatrix();
      map.requestRender();
    },
    setPointer(x, y) {
      ptr.x = Math.max(-1, Math.min(1, x));
      ptr.y = Math.max(-1, Math.min(1, y));
    },
    state,
    setTarget(p) {
      if (committed) return;
      pT = Math.max(0, Math.min(1, p));
      if (reduce) pE = pT;
    },
    target: () => pT,
    progress: () => pE,
    setDiveItem(i) {
      diveItem = Math.max(0, Math.min(n - 1, i));
    },
    onProgress(cb) {
      progressCb = cb;
    },
    onCommit(cb) {
      commitCb = cb;
    },
    onActive(cb) {
      activeCb = cb;
      lastActive = -1;
    },
    pick,
    frameWidthPx: () => frameW,
    powerOn() {
      if (reduce) {
        fade.value = 1;
        return Promise.resolve();
      }
      return new Promise<void>((resolve) => {
        const t0 = performance.now();
        const step = () => {
          const k = Math.min(1, (performance.now() - t0) / 900);
          fade.value = sstep(0, 1, k);
          if (k < 1 && !released) requestAnimationFrame(step);
          else resolve();
        };
        requestAnimationFrame(step);
      });
    },
    release,
    dispose() {
      disposed = true;
      release();
      for (const d of disposables) d.dispose();
    },
  };
}

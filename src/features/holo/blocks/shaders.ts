/**
 * Holo blocks shaders (our own code). All motion is driven by ONE time uniform (uTime) shared with the
 * map engine, so ambient animation costs nothing on the CPU.
 *
 * Block instance data (InstancedMesh):
 *   instanceMatrix  translate(ground centre) * scale(width, height, depth); the box geometry spans y 0..1
 *   aState  x hover 0..1 · y build 0..1 (construction cut) · z gold 0..1 · w dim 0..1
 *   aMeta   x floor height (world) · y kind (0 room, 1 hub, 2 mainframe pillar, 3 antenna) · z grow flash 0..1 · w seed 0..1
 *
 * Instances i, i + uCap and i + 2 * uCap are one building's body, setback crown and antenna.
 * uGain scales the emissive output (the map's bloom on medium+ tiers needs ~half).
 */
import { DN_GLSL, DN_LIGHT_DECL } from "../daynight/glsl";

import { SEASON_GLSL } from "../season/uniforms";

export const BLOCK_VERT = /* glsl */ `
attribute vec4 aState;
attribute vec4 aMeta;
attribute vec3 aBrand;     // brand primary colour (accent stripe)
attribute float aGhost;    // x-ray 0..1: this block stands in front of another brand
uniform float uTime;
uniform float uCutIdx;     // C-3 room cut: instance index (-1 none)
uniform float uReveal;     // map entry reveal 0..1: brands build last (0.6 .. 0.95, staggered)
uniform float uLift;
uniform float uFocus;      // instance index of the room in room view (-1 = none)
uniform float uCap;
${DN_LIGHT_DECL}
${DN_GLSL}
varying vec3 vLocal;
varying vec3 vSize;
varying vec3 vNormalW;
varying vec3 vViewDir;
varying vec4 vState;
varying vec4 vMeta;
varying float vFocus;
varying float vCut;
varying float vWorldY;
varying vec3 vBrand;
varying float vGhost;
varying vec2 vDn;   // D-1: x night (the whole building flips), y metres since the terminator passed it
varying vec3 vWp;
void main() {
  vGhost = aGhost;
  vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  // hover lift (+ a slow idle bob on the hub and the mainframe pillar)
  float bob = sin(uTime * 1.3 + aMeta.w * 6.283) * 0.06 * size.y * step(1.5, aMeta.y) * step(aMeta.y, 2.5);
  wp.y += aState.x * uLift + bob;
  vLocal = position * size;
  vSize = size;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vViewDir = cameraPosition - wp.xyz;
  vState = aState;
  // entry reveal: the hub first, then each brand builds with the scan line (stagger by slot)
  float slot = mod(float(gl_InstanceID), uCap);
  float st = aMeta.y > 0.5 && aMeta.y < 1.5 ? 0.5 : 0.6 + 0.2 * fract(slot * 0.618);
  vState.y = min(aState.y, clamp((uReveal - st) / 0.13, 0.0, 1.0));
  vMeta = aMeta;
  vFocus = float(abs(mod(float(gl_InstanceID), uCap) - uFocus) < 0.5);
  vCut = float(abs(mod(float(gl_InstanceID), uCap) - uCutIdx) < 0.5);
  vWorldY = wp.y;
  vWp = wp.xyz;
  vec2 ctr = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
  float since = dnSinceB(ctr, aMeta.w);
  vDn = vec2(uDayLight.x > 0.001 ? step(0.0, since) : 1.0, since);
  vBrand = aBrand;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const BLOCK_FRAG = /* glsl */ `
${SEASON_GLSL}
uniform float uTime;
uniform vec3 uBody;        // Shadows (glass body)
uniform vec3 uOutline;     // Outline cream (edges)
uniform vec3 uGold;        // Signs gold (premium edges)
uniform vec3 uActive;      // Active teal (hover, cut line)
uniform float uDetail;     // 0 low tier (no scan bands), 1 full
uniform float uGain;
uniform float uCutY;       // C-3 room cut: world y above which the cut building is gone
// D-1 day/night (the map's shared uniforms; night defaults = the original look)
${DN_LIGHT_DECL}
${DN_GLSL}
varying vec2 vDn;
varying vec3 vWp;
varying vec3 vLocal;
varying vec3 vSize;
varying vec3 vNormalW;
varying vec3 vViewDir;
varying vec4 vState;
varying vec4 vMeta;
varying float vFocus;
varying float vCut;
varying float vWorldY;
varying vec3 vBrand;
varying float vGhost;

void main() {
  float hover = vState.x;
  float build = vState.y;
  float gold = vState.z;
  float dim = vState.w;
  float floorH = max(vMeta.x, 0.001);
  float kind = vMeta.y;
  float flash = vMeta.z;
  float h = vSize.y;
  float y = vLocal.y;

  // C-3 room cut: the top of the entered building is sliced away; a teal line on the cut
  float cutLine = 0.0;
  if (vCut > 0.5) {
    if (vWorldY > uCutY) discard;
    float fwc = fwidth(vWorldY) * 1.6 + 1e-4;
    cutLine = 1.0 - smoothstep(0.0, fwc, uCutY - vWorldY);
  }

  // distance to the box's nearest EDGE: on a face one axis distance is ~0, the edge distance is the middle one
  vec3 d = vec3(vSize.x * 0.5 - abs(vLocal.x), min(y, h - y), vSize.z * 0.5 - abs(vLocal.z));
  float mn = min(d.x, min(d.y, d.z));
  float mx = max(d.x, max(d.y, d.z));
  float mid = d.x + d.y + d.z - mn - mx;
  float ew = 0.016 * min(vSize.x, vSize.z);
  float aa = fwidth(mid) * 1.2 + 1e-4;
  float edge = 1.0 - smoothstep(ew - aa, ew + aa, mid);
  float edgeGlow = exp(-mid / (ew * 5.0)) * 0.5;

  vec3 n = normalize(vNormalW);
  vec3 v = normalize(vViewDir);
  float fres = pow(1.0 - abs(dot(n, v)), 2.2);
  float isTop = step(0.5, n.y);
  float isSide = 1.0 - step(0.5, abs(n.y));

  // floors stacked by votes: a hairline at every floor boundary on the sides
  float fy = y / floorH;
  float fl = abs(fract(fy + 0.5) - 0.5) * floorH;
  float fla = fwidth(y) * 1.5 + 1e-4;
  float floorLine = isSide * (1.0 - smoothstep(0.0, fla + ew * 0.35, fl)) * step(0.5 * floorH, y) * step(y, h - 0.5 * floorH);

  // fine facade grid (windows) + a slow scan band climbing the block
  float u = abs(n.x) > 0.5 ? vLocal.z : vLocal.x;
  vec2 g = vec2(u / 2.2, y / 2.8);
  vec2 gfw = fwidth(g);
  vec2 gg = abs(fract(g) - 0.5) / max(gfw, vec2(1e-4));
  float grid = isSide * (1.0 - min(min(gg.x, gg.y), 1.0)) * (1.0 - smoothstep(0.2, 0.5, max(gfw.x, gfw.y)));
  float band = pow(0.5 + 0.5 * sin((y / max(h, 0.001)) * 6.283 - uTime * 1.2 + vMeta.w * 6.283), 16.0);
  float scan = uDetail * band * 0.16;

  vec3 edgeCol = mix(uOutline, uGold, gold);
  if (kind > 0.5 && kind < 1.5) edgeCol = mix(uOutline, uActive, 0.35);        // Tribe Center hub
  if (kind > 2.5) edgeCol = mix(uOutline, uGold, gold);                         // antenna

  // BODY = dark translucent Shadows glass under the bloom threshold; LINES (edges) carry the light.
  float g01 = clamp(y / max(h, 0.001), 0.0, 1.0);
  vec3 body = uBody * (0.2 + 0.12 * g01 + isTop * 0.1) + edgeCol * (fres * 0.07 + scan * 0.25 + grid * 0.07) + uGold * gold * 0.035;
  if (kind > 0.5 && kind < 1.5) body = uBody * (0.24 + 0.1 * g01) + uActive * (0.05 + fres * 0.08);
  vec3 lines = edgeCol * edge * 0.95 + edgeCol * (edgeGlow * 0.12 + floorLine * 0.32);
  float topFloor = smoothstep(h - floorH * 1.05, h - floorH * 0.95, y);
  lines += edgeCol * flash * (0.6 * topFloor * isSide + 0.12);       // vote growth: the newest floor lights up
  if (kind > 0.5 && kind < 1.5) lines *= 0.6;
  // hover = Active teal
  lines = mix(lines, uActive * (edge * 1.1 + edgeGlow * 0.2 + floorLine * 0.35), hover * 0.75);
  body += uActive * hover * (0.05 + fres * 0.1);
  // thin brand-colour accent stripe just under the roof line (room bodies only)
  float sy = h - min(2.2, h * 0.08);
  float sw = 0.45;
  float stripe = isSide * step(kind, 0.5) * (1.0 - smoothstep(sw - fla, sw + fla, abs(y - sy))) * step(0.01, dot(vBrand, vec3(1.0)));
  vec3 col = body + lines * uGain;
  col = mix(col, vBrand * (0.75 + 0.25 * uGain), stripe * 0.95);
  float alpha = 0.62 + fres * 0.18 + edge * 0.38 + isTop * 0.06 + floorLine * 0.12 + hover * 0.06 + stripe * 0.3;

  // D-1 day: in the white maquette ONLY the brands carry colour: a dark Shadows glass tower (lit + shadowed like the
  // model), warm gold-lit windows, strong cream edges (gold on premium), the brand stripe, its gold sign on the roof
  if (vDn.x < 0.5 && kind < 1.5) {
    float sh = dnShadow(vWp, n);
    vec3 dayc = dnLit(uBody * (0.62 + 0.22 * g01 + isTop * 0.25), n, sh) * 1.25;
    dayc += uAmbCol * fres * 0.12 * isSide;                       // the pale sky in the glass at grazing angles
    // warm windows: a share of the facade cells lit in Signs gold (fewer on the hub)
    vec2 wc = floor(g);
    float wh = fract(sin(dot(wc + vMeta.w * 17.0, vec2(127.1, 311.7))) * 43758.5453);
    vec2 wf = abs(fract(g) - 0.5);
    float win = isSide * step(wh, kind > 0.5 ? -1.0 : 0.42) * step(wf.x, 0.3) * step(wf.y, 0.24) * step(0.6, y) * (1.0 - smoothstep(0.25, 0.6, max(gfw.x, gfw.y)));
    dayc = mix(dayc, uGold * (0.62 + 0.2 * wh), win * 0.9);
    dayc += edgeCol * grid * 0.05;
    float ed = max(edge, (1.0 - smoothstep(ew * 1.6 - aa, ew * 1.6 + aa, mid)) * 0.85);
    dayc = mix(dayc, edgeCol * 0.95, ed);
    dayc += edgeCol * floorLine * 0.22 + edgeCol * flash * (0.5 * topFloor * isSide + 0.1) + uActive * hover * (0.1 + edge * 0.6);
    dayc = mix(dayc, vBrand * 0.95, stripe * 0.95);
    col = dayc;
    alpha = max(alpha, 0.96);
  }
  // the flip flash as the terminator passes
  col += uActive * dnFlash(vDn.y) * step(abs(vDn.y), 1e5) * (edge * 0.9 + 0.06) * uGain;

  // mainframe pillar / antenna: small, pulsing
  if (kind > 1.5) {
    float p = 0.75 + 0.25 * sin(uTime * 3.2 + vMeta.w * 6.283);
    col = edgeCol * p * (0.8 + edge * 0.4) * uGain;
    alpha = 0.65 + 0.3 * p;
  }

  // construction: a scan line builds the block from the ground up; above it only a faint wire ghost
  float cut = build * h;
  float scanBand = exp(-abs(y - cut) / max(0.02 * h + 0.06, 0.06));
  if (build < 0.999) {
    if (y > cut) {
      float ghost = edge * 0.35 + floorLine * 0.12;
      if (ghost < 0.02) discard;
      col = uActive * (0.6 + 0.4 * sin(uTime * 22.0 + y * 3.0));
      alpha = ghost * (0.35 + 0.65 * build);
    }
    col += uActive * scanBand * 1.2 * uGain;
    alpha = min(1.0, alpha + scanBand * 0.6);
  }

  // room view: the entered block turns into a faint shell so the room reads through it
  if (vFocus > 0.5) { if (edge < 0.05 && cutLine < 0.05) discard; alpha = edge * 0.35; col = edgeCol * edge; }

  col = mix(col, uActive * 1.1, cutLine);
  alpha = max(alpha, cutLine);

  // x-ray: a block in front of another brand keeps only its edges (and writes no depth where it is see-through)
  if (vGhost > 0.01) {
    if (edge < 0.25 && vGhost > 0.5) discard;
    col = mix(col, edgeCol * edge * 0.8, vGhost);
    alpha = mix(alpha, edge * 0.45, vGhost);
  }

  // filters / search: everything else dims
  col *= mix(1.0, 0.22, dim);
  alpha *= mix(1.0, 0.45, dim);

  gl_FragColor = vec4(col, alpha);
  // F-2 snow caps: roofs of built blocks (not the antenna / pillar, not the open room shell), dimmed with filters
  float snowCap = isTop * step(kind, 1.5) * step(0.999, build) * (1.0 - vFocus) * (1.0 - 0.8 * dim);
  float snowLip = isSide * step(kind, 1.5) * smoothstep(h - min(1.6, h * 0.1), h - 0.05, y) * (1.0 - vFocus);
  gl_FragColor = seasonSnowCap(gl_FragColor, snowCap, (snowLip + snowCap * edge) * (1.0 - 0.8 * dim), vLocal + vec3(vMeta.w * 97.0), 1.0, vec3(0.0));
}
`;

/* Light pool: a soft additive glow on the ground under each block (instanced flat quad). */
export const POOL_VERT = /* glsl */ `
attribute vec4 aPool;      // x intensity · y gold · z hover · w dim
${DN_LIGHT_DECL}
${DN_GLSL}
varying vec2 vUv;
varying vec4 vPool;
void main() {
  vUv = uv;
  vPool = aPool;
  // D-1: no light pools on the daylit maquette (they return behind the terminator)
  vPool.x *= uDayLight.x > 0.001 ? dnNight((modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xz) : 1.0;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

export const POOL_FRAG = /* glsl */ `
uniform vec3 uBlue;
uniform vec3 uGold;
uniform float uTime;
uniform float uGain;
varying vec2 vUv;
varying vec4 vPool;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float glow = exp(-r2 * 3.2) * (1.0 - smoothstep(0.6, 1.0, r2));
  float core = exp(-r2 * 14.0) * 0.7;
  float a = uGain * (glow * 0.95 + core * 0.9) * vPool.x * (1.0 + vPool.z * 0.7) * mix(1.0, 0.3, vPool.w);
  vec3 col = mix(uBlue, uGold, vPool.y);
  gl_FragColor = vec4(col * a, a);
}
`;

/* Tribe Center rings + light pillar: one merged geometry, aRing = (kind, index). kind 0 ring, 1 beam. */
export const RING_VERT = /* glsl */ `
attribute vec2 aRing;
uniform float uTime;
varying vec2 vRing;
varying vec2 vUv;
varying float vH;
void main() {
  vRing = aRing;
  vUv = uv;
  vec3 p = position;
  if (aRing.x < 0.5) {
    // rings spin (alternating direction) and breathe
    float dir = mod(aRing.y, 2.0) < 0.5 ? 1.0 : -1.0;
    float a = uTime * (0.25 + 0.12 * aRing.y) * dir;
    float c = cos(a), s = sin(a);
    p.xz = mat2(c, -s, s, c) * p.xz;
    p.y += sin(uTime * 0.9 + aRing.y * 1.7) * 0.25;
  }
  vH = position.y;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}
`;

export const RING_FRAG = /* glsl */ `
uniform vec3 uBlueHi;
uniform vec3 uIce;
uniform float uTime;
uniform float uBeamH;
uniform float uGlow;
uniform float uGain;
uniform float uNearHub;   // 0 = camera at the hub … 1 = far
varying vec2 vRing;
varying vec2 vUv;
varying float vH;
void main() {
  float a;
  vec3 col;
  if (vRing.x < 0.5) {
    // ring: dashed segments travelling around (uv.x = angle 0..1, uv.y = radial 0..1)
    float seg = step(0.35, fract(vUv.x * (12.0 + vRing.y * 8.0) - uTime * 0.4));
    float radial = 1.0 - abs(vUv.y * 2.0 - 1.0);
    a = radial * (0.4 + 0.6 * seg) * (0.95 - vRing.y * 0.15);
    col = mix(uBlueHi, uIce, 0.4 + 0.3 * seg);
  } else {
    // light beam: fades with height, soft vertical shimmer
    float t = clamp(vH / uBeamH, 0.0, 1.0);
    float side = 1.0 - abs(vUv.x * 2.0 - 1.0);
    a = pow(1.0 - t, 1.6) * 0.33 * (0.8 + 0.2 * sin(uTime * 2.0 + vH * 0.5));
    col = mix(uIce, uBlueHi, t);
  }
  a *= uGlow * uGain * uNearHub;
  gl_FragColor = vec4(col * a, a);
}
`;

/* Hologram room panel: the room art in blue light, scanlines, flicker and a framed edge. */
export const PANEL_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}
`;

export const PANEL_FRAG = /* glsl */ `
uniform float uTime;
uniform float uReveal;     // 0..1 (bottom-up materialise)
uniform float uGain;
uniform vec3 uBlue;
uniform vec3 uIce;
varying vec2 vUv;
// The hologram FRAME: dark glass, a faint grid, HUD corner brackets and the materialise line. The room art is
// drawn by the DOM (<img>, natural colours, no bloom) exactly over this quad (BlocksHandle.roomPanel()).
void main() {
  if (vUv.y > uReveal) discard;
  vec2 e = min(vUv, 1.0 - vUv);
  float frame = 1.0 - smoothstep(0.0, 0.006, min(e.x, e.y));
  float corner = step(min(e.x, e.y), 0.012) * step(max(e.x, e.y), 0.1);
  vec2 gr = abs(fract(vUv * 16.0) - 0.5);
  float grid = (1.0 - smoothstep(0.0, 0.04, 0.5 - max(gr.x, gr.y))) * 0.05;
  vec3 col = uBlue * (0.05 + grid) + uIce * (frame * 0.35 + corner * 0.8) * uGain;
  float a = 0.42 + frame * 0.4 + corner;
  float line = exp(-abs(vUv.y - uReveal) * 80.0) * step(uReveal, 0.999);
  col += uIce * line * 1.4 * uGain;
  a = min(1.0, a + line);
  gl_FragColor = vec4(col, a);
}
`;

/* Brand names: instanced billboards reading one canvas atlas (2 columns x rows of 512x64 labels), constant size
 * on screen. aLab: x atlas slot · y hover lift 0..1 · z dim/hidden 0..1 · w height above the ground (world).
 * aLab2: x premium 0/1 · y premium index. Zoom LOD (uFocusDist = camera -> ground focus distance):
 *   far  (> uMidFar): premium only, a gold dot + name beside the building
 *   mid  (uSignNear .. uMidFar): every brand name above its building
 *   close (< uSignNear): names hand over to the rooftop signs */
export const LABEL_VERT = /* glsl */ `
attribute vec4 aLab;
attribute vec4 aLab2;
uniform float uRows;
uniform float uLift;
uniform float uPx;
uniform float uViewportH;
uniform float uSignNear;
uniform float uMidFar;
uniform float uFocusDist;
uniform float uTime;
uniform float uReveal;
${DN_LIGHT_DECL}
${DN_GLSL}
varying vec2 vUv;
varying vec2 vLoc;
varying float vA;
varying float vHov;
varying float vPh;
varying float vNt;
void main() {
  vLoc = uv;
  vHov = aLab.y;
  vPh = fract(aLab.x * 0.6180339) * 6.2831853;
  vNt = uDayLight.x > 0.001 ? dnNightB((modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xz, 0.5) : 1.0; // D-1: ink by day, light by night
  vec4 c = viewMatrix * modelMatrix * vec4(instanceMatrix[3].xyz + vec3(0.0, aLab.w + aLab.y * uLift, 0.0), 1.0);
  float built = smoothstep(0.85, 1.0, clamp((uReveal - (0.6 + 0.2 * fract(aLab.x * 0.618))) / 0.13, 0.0, 1.0));
  float wpp = -c.z * 2.0 / (projectionMatrix[1][1] * uViewportH);
  float prem = aLab2.x;
  float mid = smoothstep(uSignNear * 0.92, uSignNear * 1.05, uFocusDist) * (1.0 - smoothstep(uMidFar * 0.95, uMidFar * 1.08, uFocusDist));
  float far = smoothstep(uMidFar * 0.95, uMidFar * 1.08, uFocusDist);
  float w = uPx * wpp * mix(1.0, 0.92, far);
  float side = mod(aLab2.y, 2.0) < 0.5 ? 1.0 : -1.0;
  c.xy += position.xy * vec2(w, w / 8.0);
  c.x += side * (w * 0.5 - 6.0 * wpp) * far * prem;
  c.y += w / 16.0 + 4.0 * wpp;
  float col = mod(aLab.x, 2.0);
  float row = floor(aLab.x / 2.0);
  vUv = vec2((col + uv.x) / 2.0, 1.0 - (row + 1.0 - uv.y) / uRows);
  vA = max(mid, far * prem) * (1.0 - aLab.z) * step(0.0, -c.z) * built;
  gl_Position = projectionMatrix * c;
}
`;

export const LABEL_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uGain;
uniform float uTime;
uniform float uRows;
uniform float uWave;       // 0 = off (reduced motion)
varying vec2 vUv;
varying vec2 vLoc;
varying float vA;
varying float vHov;
varying float vPh;
varying float vNt;   // D-1: 1 night (cream / gold light), 0 day (dark ink on the cream model); flips with the sweep
void main() {
  if (vA < 0.01) discard;
  // a slow wave travelling through the letters (~0.3 Hz, ~1.5 px; stronger on hover): each column of the name
  // samples a little higher / lower, so the glyphs ride the wave with a slight tilt
  float amp = uWave * (0.055 + 0.08 * vHov);
  float w = sin(vLoc.x * 9.0 - uTime * 1.9 + vPh);
  vec2 uv = vUv + vec2(0.0, amp * w / uRows);
  vec4 t = texture2D(uMap, uv);
  float a = t.a * vA;
  if (a < 0.01) discard;
  vec3 c = t.rgb * (0.8 + 0.2 * uGain);
  // by day the label inverts: the letters become ink (gold names a dark gold), the atlas' dark halo a cream paper
  // tag behind them (a dark smear would muddy the white model)
  float k = smoothstep(0.12, 0.45, dot(t.rgb, vec3(0.3, 0.59, 0.11)));
  vec3 dayC = mix(vec3(0.905, 0.879, 0.815), t.rgb * 0.07, k);
  float dayA = mix(a * 0.8, min(1.0, a * 1.15), k);
  gl_FragColor = vec4(mix(dayC, c, vNt), mix(dayA, a, vNt));
}
`;

/* Rooftop SIGNS: one instanced quad per brand, standing on the roof and turning (yaw only) to face the camera.
 * Atlas: dark Canvas plate, gold frame, logo + brand name in Signs gold (cols x rows slots, 4:1).
 * aSign: x atlas slot · y width (world) · z base height (world) · w visibility 0..1 (0 = hidden / cut). */
export const SIGN_VERT = /* glsl */ `
attribute vec4 aSign;
uniform float uRows;
uniform float uCols;
uniform float uSignNear;
uniform float uFocusDist;
uniform float uLift;
uniform float uReveal;
uniform float uTime;
varying vec2 vUv;
varying vec2 vLoc;
varying float vA;
varying float vPh;
void main() {
  vLoc = uv;
  vPh = fract(aSign.x * 0.6180339) * 6.2831853;
  vec3 base = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz + vec3(0.0, aSign.z, 0.0);
  // entry: the gold sign flickers on (neon start) just after its building completes
  float done = (uReveal - (0.6 + 0.2 * fract(aSign.x * 0.618))) / 0.13;
  float on = clamp((done - 1.0) * 6.0, 0.0, 1.0);
  float flick = step(0.45, fract(sin(floor(uTime * 24.0) * 12.9898 + aSign.x * 78.233) * 43758.5453));
  float lit = on >= 1.0 ? 1.0 : on * flick;
  vec2 f = cameraPosition.xz - base.xz;
  float fl = length(f);
  f = fl > 1e-3 ? f / fl : vec2(0.0, 1.0);
  vec3 right = vec3(f.y, 0.0, -f.x);
  float w = aSign.y;
  vec3 p = base + right * position.x * w + vec3(0.0, (position.y + 0.5) * w * 0.25, 0.0);
  float col = mod(aSign.x, uCols);
  float row = floor(aSign.x / uCols);
  vUv = vec2((col + uv.x) / uCols, 1.0 - (row + 1.0 - uv.y) / uRows);
  vA = aSign.w * (1.0 - smoothstep(uSignNear * 0.95, uSignNear * 1.08, uFocusDist)) * lit;
  // storefronts: the brand's FASCIA carries its name towards the front (south); the floating roof sign only shows
  // when the camera looks at the building from behind / the side, where the fascia cannot be read
  vA *= 1.0 - smoothstep(-0.3, 0.05, f.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const SIGN_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uGain;
uniform float uTime;
uniform float uRows;
uniform float uWave;
varying vec2 vUv;
varying vec2 vLoc;
varying float vA;
varying float vPh;
void main() {
  if (vA < 0.01) discard;
  // the name on the plate waves gently (the plate frame stays put: only the text band, away from the border)
  float band = smoothstep(0.12, 0.2, vLoc.y) * (1.0 - smoothstep(0.8, 0.88, vLoc.y)) * smoothstep(0.04, 0.1, vLoc.x) * (1.0 - smoothstep(0.9, 0.96, vLoc.x));
  float w = sin(vLoc.x * 7.0 - uTime * 1.9 + vPh);
  vec2 uv = vUv + vec2(0.0, uWave * 0.02 * w * band / uRows);
  vec4 t = texture2D(uMap, uv);
  float a = t.a * vA;
  if (a < 0.02) discard;
  gl_FragColor = vec4(t.rgb * (0.78 + 0.22 * uGain), a);
}
`;

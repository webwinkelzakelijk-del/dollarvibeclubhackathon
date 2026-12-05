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

export const BLOCK_VERT = /* glsl */ `
attribute vec4 aState;
attribute vec4 aMeta;
uniform float uTime;
uniform float uLift;
uniform float uFocus;      // instance index of the room in room view (-1 = none)
uniform float uCap;
varying vec3 vLocal;
varying vec3 vSize;
varying vec3 vNormalW;
varying vec3 vViewDir;
varying vec4 vState;
varying vec4 vMeta;
varying float vFocus;
void main() {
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
  vMeta = aMeta;
  vFocus = float(abs(mod(float(gl_InstanceID), uCap) - uFocus) < 0.5);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const BLOCK_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uBlue;
uniform vec3 uBlueHi;
uniform vec3 uGold;
uniform vec3 uGoldHi;
uniform vec3 uIce;
uniform float uDetail;     // 0 low tier (no scan bands), 1 full
uniform float uGain;
varying vec3 vLocal;
varying vec3 vSize;
varying vec3 vNormalW;
varying vec3 vViewDir;
varying vec4 vState;
varying vec4 vMeta;
varying float vFocus;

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

  // distance to the box's nearest EDGE: on a face one axis distance is ~0, the edge distance is the middle one
  vec3 d = vec3(vSize.x * 0.5 - abs(vLocal.x), min(y, h - y), vSize.z * 0.5 - abs(vLocal.z));
  float mn = min(d.x, min(d.y, d.z));
  float mx = max(d.x, max(d.y, d.z));
  float mid = d.x + d.y + d.z - mn - mx;
  float ew = 0.02 * min(vSize.x, vSize.z);
  float aa = fwidth(mid) * 1.2 + 1e-4;
  float edge = 1.0 - smoothstep(ew - aa, ew + aa, mid);
  float edgeGlow = exp(-mid / (ew * 6.0)) * 0.6;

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

  // scanlines: fine static raster + a slow bright band climbing the block
  float raster = 0.5 + 0.5 * sin(y * 38.0 / max(floorH, 0.5));
  float band = pow(0.5 + 0.5 * sin((y / max(h, 0.001)) * 6.283 * 1.0 - uTime * 1.6 + vMeta.w * 6.283), 14.0);
  float scan = uDetail * (raster * 0.06 + band * 0.22);

  vec3 base = mix(uBlue, uGold, gold);
  vec3 hi = mix(uBlueHi, uGoldHi, gold);
  if (kind > 0.5 && kind < 1.5) { base = mix(uBlue, uBlueHi, 0.6); hi = mix(uBlueHi, uIce, 0.6); }      // hub: brighter, whiter
  if (kind > 1.5) { base = mix(uBlueHi, uIce, 0.35); hi = uIce; }                   // mainframe pillar / antenna
  if (kind > 2.5 && gold > 0.5) { base = uGoldHi; hi = mix(uGoldHi, uIce, 0.5); }

  // inner body: deeper at the foot, lighter towards the roof (glass catching the sky)
  float grad = 0.62 + 0.45 * clamp(y / max(h, 0.001), 0.0, 1.0);
  vec3 col = mix(base, hi, 0.35) * grad;
  col += hi * (fres * 0.6 + edgeGlow * 0.45 + floorLine * 0.5 + scan) + mix(hi, uIce, 0.45) * edge * 0.75;
  col += hi * isTop * 0.35;
  float alpha = 0.66 + fres * 0.22 + edge * 0.3 + isTop * 0.1 + floorLine * 0.15;

  // vote growth flash: the newest floor lights up
  float topFloor = smoothstep(h - floorH * 1.05, h - floorH * 0.95, y);
  col += hi * flash * (0.9 * topFloor + 0.35);

  // hover: brighter
  col *= 1.0 + hover * 0.55;
  alpha = min(1.0, alpha + hover * 0.12);

  // pillar pulse
  if (kind > 1.5) {
    float p = 0.75 + 0.25 * sin(uTime * 3.2);
    col *= p * 1.25;
    alpha = 0.65 + 0.3 * p;
  }

  // construction: a scan line builds the block from the ground up; above it only a faint wire ghost
  float cut = build * h;
  float scanBand = exp(-abs(y - cut) / max(0.02 * h + 0.06, 0.06));
  if (build < 0.999) {
    if (y > cut) {
      float ghost = edge * 0.35 + floorLine * 0.12;
      if (ghost < 0.02) discard;
      col = hi * (0.6 + 0.4 * sin(uTime * 22.0 + y * 3.0));
      alpha = ghost * (0.35 + 0.65 * build);
    }
    col += uIce * scanBand * 1.6;
    alpha = min(1.0, alpha + scanBand * 0.6);
  }

  // room view: the entered block turns into a faint shell so the hologram panel reads through it
  if (vFocus > 0.5) { if (edge < 0.05) discard; alpha = edge * 0.35; col = hi * edge; }

  // filters / search: everything else dims
  col *= mix(1.0, 0.22, dim);
  alpha *= mix(1.0, 0.45, dim);

  gl_FragColor = vec4(col * uGain, alpha);
}
`;

/* Light pool: a soft additive glow on the ground under each block (instanced flat quad). */
export const POOL_VERT = /* glsl */ `
attribute vec4 aPool;      // x intensity · y gold · z hover · w dim
varying vec2 vUv;
varying vec4 vPool;
void main() {
  vUv = uv;
  vPool = aPool;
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
  float a = uGain * (glow * 1.3 + core * 1.5) * vPool.x * (1.0 + vPool.z * 0.7) * mix(1.0, 0.3, vPool.w);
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
  a *= uGlow * uGain;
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
uniform sampler2D uMap;
uniform float uHasMap;
uniform float uTime;
uniform float uReveal;     // 0..1 (bottom-up materialise)
uniform vec3 uBlue;
uniform vec3 uIce;
uniform vec3 uTeal;
uniform vec4 uMf;         // mainframe box in uv (x0, y0, x1, y1), y up
uniform float uMfHover;
uniform float uGain;
varying vec2 vUv;
void main() {
  if (vUv.y > uReveal) discard;
  vec4 tex = uHasMap > 0.5 ? texture2D(uMap, vUv) : vec4(0.0);
  // keep the art's own colours but push them into the hologram range
  float lum = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
  vec3 holo = mix(tex.rgb, uIce * lum + uBlue * 0.2, 0.12) * 1.12;
  float scan = 0.94 + 0.06 * sin(vUv.y * 700.0 + uTime * 6.0);
  float flick = 0.97 + 0.03 * sin(uTime * 31.0) * sin(uTime * 7.3);
  // framed edge (HUD bracket feel)
  vec2 e = min(vUv, 1.0 - vUv);
  float frame = 1.0 - smoothstep(0.0, 0.012, min(e.x, e.y));
  float corner = step(min(e.x, e.y), 0.02) * step(max(e.x, e.y), 0.12);
  float glowBg = 0.16 + 0.1 * (1.0 - length(vUv - 0.5) * 1.6);
  vec3 col = mix(uBlue * glowBg, holo * scan * flick, tex.a) + uIce * (frame * 0.7 + corner);
  float a = max(tex.a * 0.97, glowBg + frame * 0.6 + corner);
  // MAINFRAME hotspot: the art's own mainframe box glows and a light column rises from it
  vec2 c = vec2((uMf.x + uMf.z) * 0.5, (uMf.y + uMf.w) * 0.5);
  vec2 hs = vec2(uMf.z - uMf.x, uMf.w - uMf.y) * 0.5;
  vec2 q = abs(vUv - c) - hs;
  float inBox = step(max(q.x, q.y), 0.0);
  float ring = exp(-abs(max(q.x, q.y)) * 220.0);
  float pulse = 0.65 + 0.35 * sin(uTime * 3.4);
  float colX = 1.0 - smoothstep(hs.x * 0.55, hs.x * 1.05, abs(vUv.x - c.x));
  float above = step(c.y, vUv.y) * (1.0 - smoothstep(0.0, 1.0 - c.y, vUv.y - c.y));
  float stripes = 0.6 + 0.4 * sin((vUv.y - uTime * 0.12) * 140.0);
  float beam = colX * above * stripes * (0.35 + 0.25 * uMfHover) * pulse;
  vec3 mfCol = mix(uTeal, uIce, 0.35);
  col += mfCol * (ring * (1.3 + uMfHover) * pulse + inBox * 0.22 * pulse + beam);
  a = max(a, max(ring * 0.9, beam * 0.8));
  // materialise line
  float line = exp(-abs(vUv.y - uReveal) * 80.0) * step(uReveal, 0.999);
  col += uIce * line * 2.0;
  col *= mix(0.58, 1.0, step(0.99, uGain));
  a = min(1.0, a + line);
  gl_FragColor = vec4(col, a);
}
`;

/* Brand name holograms: instanced billboards reading one canvas atlas (2 columns x rows of 512x64 labels).
 * aLab: x atlas slot · y hover lift 0..1 · z dim 0..1 · w height above the ground (world). Fade in at close zoom. */
export const LABEL_VERT = /* glsl */ `
attribute vec4 aLab;
uniform float uRows;
uniform float uW;
uniform float uLift;
uniform float uNear;
uniform float uFar;
uniform float uTime;
varying vec2 vUv;
varying float vA;
void main() {
  vec4 c = viewMatrix * modelMatrix * vec4(instanceMatrix[3].xyz + vec3(0.0, aLab.w + aLab.y * uLift, 0.0), 1.0);
  float d = -c.z;
  c.xy += position.xy * vec2(uW, uW / 8.0);
  c.y += sin(uTime * 1.1 + aLab.x) * uW * 0.01;
  float col = mod(aLab.x, 2.0);
  float row = floor(aLab.x / 2.0);
  vUv = vec2((col + uv.x) / 2.0, 1.0 - (row + 1.0 - uv.y) / uRows);
  vA = smoothstep(uFar, uNear, d) * (1.0 - aLab.z) * step(0.0, aLab.x);
  gl_Position = projectionMatrix * c;
}
`;

export const LABEL_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uGain;
uniform float uTime;
varying vec2 vUv;
varying float vA;
void main() {
  if (vA < 0.01) discard;
  vec4 t = texture2D(uMap, vUv);
  float scan = 0.85 + 0.15 * sin(vUv.y * 900.0 - uTime * 4.0);
  float a = t.a * vA;
  if (a < 0.01) discard;
  gl_FragColor = vec4(t.rgb * scan * uGain * 1.2, a);
}
`;

/**
 * C-5 — GLSL for the billboards. Two instanced draws share the same per-instance attributes:
 *   SCREEN: the card from the shared atlas, chosen on the GPU from the time uniform (card cycle + glitch-slice
 *           transition), scanlines, subtle RGB fringe, rare flicker / glitch, GPU countdown digits, brightness cap.
 *   FRAME:  thin cream neon edges with chamfered corners, tick marks, accent corner brackets, the tag plate
 *           (LIVE / AD / NEW, text cut out of an accent plate), a small mono label and the pole to the ground.
 * MIRROR (define): the same draw mirrored below the ground plane with its depth snapped onto the ground (the tier-2
 * fake reflection: occluded by whatever stands in front, faded with depth, additive).
 *
 * Per instance:  iPos  = centre xyz, yaw      iSize = w, h, pole (0/1), seed
 *                iCards = up to 4 card ids    iMeta = card count, period (s), phase (s), countdown target (map s, <0 none)
 *                iColor = accent rgb, tag id  iMisc = label id, slot index, brightness, kind (0 brand 1 landmark 2 arterial 3 banner)
 */
import { DN_GLSL_FALLBACK } from "../daynight/glsl";

export const BB_COMMON = /* glsl */ `
attribute vec4 iPos;
attribute vec4 iSize;
attribute vec4 iCards;
attribute vec4 iMeta;
attribute vec4 iColor;
attribute vec4 iMisc;
uniform float uHover;   // slot index under the pointer (-1 none)
uniform float uHide;    // slot index hidden (room view of that brand), -1 none
uniform float uShow;    // 0..1 global reveal of the billboard layer
vec3 bbRight(float yaw) { return vec3(cos(yaw), 0.0, -sin(yaw)); }
vec3 bbNormal(float yaw) { return vec3(sin(yaw), 0.0, cos(yaw)); }
`;

/** mirrored copy: world y -> -y; depth snapped to where the eye ray crosses the ground (so the reflection is
 *  hidden by whatever stands in front of that ground point, never by the ground itself) */
const MIRROR_POS = /* glsl */ `
#ifdef MIRROR
  vMirrorDepth = max(0.0, w.y);
  w.y = -w.y;
  vec4 clip = projectionMatrix * viewMatrix * vec4(w, 1.0);
  vec3 eye = cameraPosition;
  float tgr = eye.y / max(1e-3, eye.y - w.y);
  vec3 gp = eye + (w - eye) * clamp(tgr, 0.0, 1.0);
  vec4 gc = projectionMatrix * viewMatrix * vec4(gp, 1.0);
  clip.z = (gc.z / gc.w - 0.0004) * clip.w;
  gl_Position = clip;
#else
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
#endif
`;

export const SCREEN_VERT = /* glsl */ `
#HOLO_COMMON
${BB_COMMON}
varying vec2 vUv;
varying vec3 vWorld;
varying float vMirrorDepth;
flat varying vec4 vCards;
flat varying vec4 vMeta;
flat varying vec4 vColor;
flat varying vec4 vMisc;
flat varying vec4 vSize;
void main() {
  vec3 c = iPos.xyz;
  float yaw = iPos.w;
  // reveal: the screen unrolls from its centre line with the map tile it stands on
  float prog = holoRise(holoTileProgress(c.xz)) * uShow;
  float hide = (abs(iMisc.y - uHide) < 0.5) ? 0.0 : 1.0;
  vec2 lp = position.xy * vec2(iSize.x, iSize.y * prog) * hide;
  vec3 w = c + bbRight(yaw) * lp.x + vec3(0.0, lp.y, 0.0);
  vUv = position.xy + 0.5;
  vWorld = w;
  vCards = iCards;
  vMeta = iMeta;
  vColor = iColor;
  vMisc = iMisc;
  vSize = iSize;
  vMirrorDepth = 0.0;
  ${MIRROR_POS}
}
`;

export const SCREEN_FRAG = /* glsl */ `
#HOLO_COMMON
uniform sampler2D uAtlas;
uniform sampler2D uTable;
uniform float uGain;
uniform float uCap;
uniform float uMotion;   // 0 with reduced motion: no glitch / roll / flicker
uniform vec3 uCream;     // D-1: the paper of the printed day panel
uniform float uMirrorK;
uniform float uHover;
varying vec2 vUv;
varying vec3 vWorld;
varying float vMirrorDepth;
flat varying vec4 vCards;
flat varying vec4 vMeta;
flat varying vec4 vColor;
flat varying vec4 vMisc;
flat varying vec4 vSize;

const float TABLE_W = 256.0;
vec4 rectOf(float id) { return texelFetch(uTable, ivec2(int(id), 0), 0); }
vec4 flagsOf(float id) { return texelFetch(uTable, ivec2(int(id), 1), 0); }
float cardAt(float k) {
  float i = mod(k, max(vMeta.x, 1.0));
  return i < 0.5 ? vCards.x : i < 1.5 ? vCards.y : i < 2.5 ? vCards.z : vCards.w;
}
float h1(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
float h2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

/** sample card id at screen uv (u right, v up) */
vec3 sampleCard(float id, vec2 uv, float fringe) {
  if (id < 0.0) return vec3(0.02, 0.025, 0.035);
  vec4 r = rectOf(id);
  vec4 f = flagsOf(id);
  vec2 cu = f.x > 0.5 ? vec2(1.0 - uv.y, 1.0 - uv.x) : vec2(uv.x, 1.0 - uv.y);
  cu = clamp(cu, 0.0, 1.0);
  vec2 a = mix(r.xy, r.zw, cu);
  float du = fringe * (r.z - r.x);
  vec3 col;
  col.r = texture2D(uAtlas, a + vec2(du, 0.0)).r;
  col.g = texture2D(uAtlas, a).g;
  col.b = texture2D(uAtlas, a - vec2(du, 0.0)).b;
  return col;
}

/** live countdown digits "HH:MM:SS" over the card's countdown area while the target is in the future */
vec3 countdown(vec3 col, float id, vec2 uv, float now) {
  vec4 f = flagsOf(id);
  float remain = vMeta.w - now;
  if (f.y < 0.5 || vMeta.w < 0.0 || remain <= 0.0) return col;
  vec2 box0 = vec2(0.04, 0.27);
  vec2 box1 = vec2(0.80, 0.62);
  if (uv.x < box0.x || uv.x > box1.x || uv.y < box0.y || uv.y > box1.y) return col;
  vec2 q = (uv - box0) / (box1 - box0);
  float slot = floor(q.x * 8.0);
  float lx = fract(q.x * 8.0);
  float s = floor(remain);
  float hh = min(99.0, floor(s / 3600.0));
  float mm = floor(mod(s, 3600.0) / 60.0);
  float ss = mod(s, 60.0);
  float g = 10.0;
  if (slot < 0.5) g = floor(hh / 10.0);
  else if (slot < 1.5) g = mod(hh, 10.0);
  else if (slot < 2.5) g = 10.0;
  else if (slot < 3.5) g = floor(mm / 10.0);
  else if (slot < 4.5) g = mod(mm, 10.0);
  else if (slot < 5.5) g = 10.0;
  else if (slot < 6.5) g = floor(ss / 10.0);
  else g = mod(ss, 10.0);
  vec4 r = rectOf(g);
  float a = texture2D(uAtlas, mix(r.xy, r.zw, vec2(lx, 1.0 - q.y))).a;
  vec3 bg = vec3(0.0063, 0.0080, 0.0123); // Canvas, linear
  return mix(bg, vColor.rgb * 1.05, a);
}

void main() {
  float now = uTime;
  vec2 uv = vUv;
  float seed = vSize.w;
  float tt = now + vMeta.z;
  float period = max(vMeta.y, 1.0);
  float k = floor(tt / period);
  float local = tt - k * period;
  float id = cardAt(k);
  float prev = cardAt(k - 1.0);
  // ---- card switch: glitch slices for ~0.45 s, the old card showing through some of them ----
  float sw = (1.0 - smoothstep(0.0, 0.45, local)) * uMotion;
  // ---- rare ambient glitch (a few frames every ~10 s per screen) ----
  float gslot = floor(now * 3.0 + seed * 17.0);
  float rare = step(0.972, h1(gslot + seed * 31.0)) * uMotion;
  float glitch = max(sw, rare * 0.6);
  float slice = floor(uv.y * 18.0 + h1(k + seed) * 7.0);
  float sh = h2(vec2(slice, floor(now * 24.0)));
  if (glitch > 0.0) {
    uv.x += (sh - 0.5) * 0.22 * glitch * step(0.55, h2(vec2(slice, k)));
    if (sw > 0.0 && h2(vec2(slice * 3.1, k)) < sw * 0.7) id = prev;
  }
  float fringe = 0.0018 + 0.012 * glitch;
  vec3 col = sampleCard(id, uv, fringe);
  col = countdown(col, id, uv, now);
  vec3 raw = countdown(sampleCard(id, vUv, 0.0), id, vUv, now); // D-1: the clean card for the printed (day) panel
  // ---- CRT: scanlines (faded out where they would alias), rolling bar, flicker ----
  float lines = vSize.y * 2.2;
  float sl = uv.y * lines;
  float aa = 1.0 - smoothstep(0.25, 0.6, fwidth(sl));
  col *= 1.0 - 0.22 * aa * (0.5 + 0.5 * sin(sl * 6.2831));
  float roll = fract(now * 0.11 + seed);
  col *= 1.0 + 0.18 * uMotion * smoothstep(0.06, 0.0, abs(uv.y - (1.0 - roll)));
  col *= 1.0 - 0.05 * uMotion * step(0.5, h1(floor(now * 30.0) + seed * 5.0)) * rare;
  // edge falloff + accent glow at the rim
  vec2 e = min(uv, 1.0 - uv) * vec2(vSize.x, vSize.y);
  float rim = 1.0 - smoothstep(0.0, 0.9, min(e.x, e.y));
  col = mix(col, vColor.rgb * 0.55, rim * 0.5);
  float hover = abs(vMisc.y - uHover) < 0.5 ? 1.25 : 1.0;
  float far = smoothstep(500.0, 1800.0, distance(cameraPosition, vWorld));
  col = mix(col, vColor.rgb * (0.25 + 0.5 * dot(col, vec3(0.33))), far * 0.7) * (1.0 - 0.45 * far);
  col *= uGain * vMisc.z * hover;
  // never a white blow-out: cap each channel, keep the hue
  float m = max(col.r, max(col.g, col.b));
  if (m > uCap) col *= uCap / m;
  float atm = holoAtmos(vWorld);
#ifdef MIRROR
  float fade = exp(-vMirrorDepth / max(4.0, vSize.y * 1.4)) * uMirrorK;
  vec3 pos = vWorld; pos.y = -pos.y;
  atm = holoAtmos(pos);
  gl_FragColor = vec4(col * fade * atm, 1.0);
#else
  if (!gl_FrontFacing) col = vec3(0.007, 0.009, 0.013);
  // D-1 day: a printed paper panel - cream paper, the card's light turned into ink (its hue kept, darkened), no CRT;
  // the screen powers up (scanline flicker on) as the terminator passes
  float nt = uDayLight.x > 0.001 ? dnNight(vWorld.xz) : 1.0;
  if (nt < 0.999) {
    float lum = dot(raw, vec3(0.2126, 0.7152, 0.0722));
    float inkM = smoothstep(0.04, 0.45, lum);
    vec3 hue = raw / max(max(raw.r, max(raw.g, raw.b)), 1e-3);
    vec3 inkC = mix(DN_INK, hue * 0.22, 0.55);
    vec3 paper = uCream * 0.9 * (0.94 + 0.06 * (1.0 - rim));
    vec3 printed = mix(paper, inkC, inkM * 0.92);
    printed *= uAmbCol * 0.9 + uSunCol * 0.45;
    if (!gl_FrontFacing) printed = uCream * 0.55;
    float pw = step(0.5, fract(uTime * 13.0 + seed)) * dnFlash(dnSince(vWorld.xz)) ; // power-up flicker at the front
    col = mix(printed, col, clamp(nt + pw, 0.0, 1.0));
  }
  gl_FragColor = vec4(mix(uFogColor, col, atm), 1.0);
#endif
  #include <colorspace_fragment>
}
`;

export const FRAME_VERT = /* glsl */ `
#HOLO_COMMON
${BB_COMMON}
attribute vec2 aUnit;
attribute vec2 aCham;
attribute vec4 aLine;   // tangent xy (line), side across, end along (-1/1)
attribute float aKind;  // 0 edge, 1 tick, 2 bracket, 3 tag, 4 label, 5 pole
attribute vec2 aUV;
varying vec2 vUv;
varying vec3 vWorld;
varying float vKind;
varying float vMirrorDepth;
varying float vFar;
flat varying vec4 vColor;
flat varying vec4 vMisc;
flat varying vec4 vSize;
void main() {
  vec3 c = iPos.xyz;
  float yaw = iPos.w;
  float prog = holoRise(holoTileProgress(c.xz)) * uShow;
  float hide = (abs(iMisc.y - uHide) < 0.5) ? 0.0 : 1.0;
  float W = iSize.x;
  float H = iSize.y * prog;
  float cham = min(iSize.x, iSize.y) * 0.1;
  vec3 R = bbRight(yaw);
  vec3 N = bbNormal(yaw);
  vec2 lp = aUnit * vec2(W, H) + aCham * cham;
  // line thickness: a fixed share of the screen up close, about 1.3 css px far away
  float camD = distance(cameraPosition, c);
  float th = max(min(iSize.x, iSize.y) * 0.007, camD * 0.0011) * (abs(iMisc.y - uHover) < 0.5 ? 1.7 : 1.0);
  // far away the frame is only a hint (thick lines would turn every billboard into a white speck)
  vFar = smoothstep(450.0, 1600.0, camD);
  if (aKind == 1.0) th *= 0.7;
  vec2 tg = aLine.xy;
  vec2 nn = vec2(-tg.y, tg.x);
  lp += (nn * aLine.z + tg * aLine.w) * th;
  vec3 w = c + R * lp.x + vec3(0.0, lp.y, 0.0) + N * 0.06;
  if (aKind == 5.0) {
    // pole: only for slots on a pole, bottom vertex on the ground
    if (iSize.z < 0.5) w = c;
    else if (aUV.y > 0.5) w.y = 0.0;
  }
  w = mix(c, w, hide * step(0.001, prog));
  vUv = aUV;
  vWorld = w;
  vKind = aKind;
  vColor = iColor;
  vMisc = iMisc;
  vSize = iSize;
  vMirrorDepth = 0.0;
  ${MIRROR_POS}
}
`;

export const FRAME_FRAG = /* glsl */ `
#HOLO_COMMON
uniform sampler2D uAtlas;
uniform sampler2D uTable;
uniform vec3 uCream;
uniform vec3 uShadows;
uniform float uGain;
uniform float uMirrorK;
uniform float uHover;
varying vec2 vUv;
varying vec3 vWorld;
varying float vKind;
varying float vMirrorDepth;
varying float vFar;
flat varying vec4 vColor;
flat varying vec4 vMisc;
flat varying vec4 vSize;
vec4 rectOf(float id) { return texelFetch(uTable, ivec2(int(id), 0), 0); }
void main() {
  float hover = abs(vMisc.y - uHover) < 0.5 ? 1.0 : 0.0;
  vec3 col;
  float k = vKind;
  if (k < 0.5) col = mix(uCream * 0.62, vColor.rgb * 0.9, hover * 0.6);
  else if (k < 1.5) col = uShadows * 0.9 + uCream * 0.12;
  else if (k < 2.5) col = vColor.rgb * 0.8;
  else if (k < 3.5) {
    // tag: accent plate, the text cut out (additive: the letters read dark)
    float id = vColor.w;
    float a = 0.0;
    if (id >= 0.0) { vec4 r = rectOf(id); a = texture2D(uAtlas, mix(r.xy, r.zw, vec2(vUv.x, 1.0 - vUv.y))).a; }
    col = vColor.rgb * 0.62 * (1.0 - a);
  } else if (k < 4.5) {
    float id = vMisc.x;
    float a = 0.0;
    if (id >= 0.0) { vec4 r = rectOf(id); a = texture2D(uAtlas, mix(r.xy, r.zw, vec2(vUv.x, 1.0 - vUv.y))).a; }
    col = uCream * 0.5 * a;
  } else {
    // pole: Shadows, fading towards the ground
    col = uShadows * (0.35 + 0.35 * (1.0 - vUv.y));
  }
  col *= uGain * (1.0 + hover * 0.35) * (1.0 - 0.75 * vFar);
  col *= uDayLight.x > 0.001 ? mix(0.12, 1.0, dnNight(vWorld.xz)) : 1.0; // D-1: the additive frame light is off by day
  float atm = holoAtmos(vWorld);
#ifdef MIRROR
  vec3 pos = vWorld; pos.y = -pos.y;
  atm = holoAtmos(pos);
  col *= exp(-vMirrorDepth / max(4.0, vSize.y * 1.4)) * uMirrorK;
#endif
  gl_FragColor = vec4(col * atm, 1.0);
  #include <colorspace_fragment>
}
`;

/** wet street sheen (tier 3+): an additive plane sampling three's Reflector target, fresnel + puddles + mip blur */
export const SHEEN_VERT = /* glsl */ `
uniform mat4 textureMatrix;
varying vec4 vUvP;
varying vec3 vWorld;
void main() {
  vUvP = textureMatrix * vec4(position, 1.0);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const SHEEN_FRAG = /* glsl */ `
#HOLO_COMMON
uniform sampler2D tDiffuse;
uniform vec3 color;
uniform float uStrength;
uniform vec3 uFloor;
varying vec4 vUvP;
varying vec3 vWorld;
float vn(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = holoHash(i);
  float b = holoHash(i + vec2(1.0, 0.0));
  float c = holoHash(i + vec2(0.0, 1.0));
  float d = holoHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
void main() {
  vec2 p = vWorld.xz;
  // puddles: sharp, strong mirror; between them a rough, blurred wet sheen
  float n = vn(p * 0.021) * 0.62 + vn(p * 0.063 + 11.0) * 0.38;
  float puddle = smoothstep(0.5, 0.6, n);
  float ripple = (vn(p * 0.7 + vec2(uTime * 0.35, -uTime * 0.21)) - 0.5);
  vec2 uv = vUvP.xy / vUvP.w;
  uv.x += ripple * mix(0.006, 0.0025, puddle);
  uv.y += (vn(p * 0.05) - 0.5) * 0.004;
  float bias = mix(3.2, 0.8, puddle);
  vec2 px = vec2(0.004, 0.0);
  vec3 c = texture2D(tDiffuse, uv, bias).rgb * 0.4;
  c += texture2D(tDiffuse, uv + px, bias + 0.5).rgb * 0.15;
  c += texture2D(tDiffuse, uv - px, bias + 0.5).rgb * 0.15;
  c += texture2D(tDiffuse, uv + px.yx * 2.5, bias + 0.8).rgb * 0.15;
  c += texture2D(tDiffuse, uv - px.yx * 2.5, bias + 0.8).rgb * 0.15;
  c = max(c - uFloor, 0.0);
  vec3 V = normalize(cameraPosition - vWorld);
  float fres = 0.3 + 0.7 * pow(1.0 - clamp(V.y, 0.0, 1.0), 2.2);
  float wet = mix(0.4, 1.0, puddle);
  float edge = 1.0 - step(uWorldR - 1.0, max(abs(p.x), abs(p.y)));
  float k = uStrength * wet * fres * holoAtmos(vWorld) * holoTileProgress(p) * edge;
  vec3 col = c * color * k;
  float m = max(col.r, max(col.g, col.b));
  if (m > 0.32) col *= 0.32 / m;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

/** stand-in for the map's shared GLSL when a host has none (dev harness): atmosphere 1, tiles revealed */
export const HOLO_COMMON_FALLBACK = /* glsl */ `
uniform float uTime;
uniform float uWorldR;
float holoHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float holoTileProgress(vec2 xz) { return 1.0; }
float holoRise(float p) { return p; }
float holoAtmos(vec3 wp) { return 1.0; }
const vec4 uDayLight = vec4(0.0, 0.0, 1.0, 1.0);
const vec3 uFogColor = vec3(0.0);
const vec3 uAmbCol = vec3(0.5);
const vec3 uSunCol = vec3(0.5);
const vec3 uSunDir = vec3(0.0, 1.0, 0.0);
${DN_GLSL_FALLBACK}
`;

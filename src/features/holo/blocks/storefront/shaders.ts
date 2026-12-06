/**
 * STOREFRONT shaders (our own GLSL): one material for every storefront part (boxes + tapered cylinders), so all
 * brand buildings draw in 2 instanced calls. Toon / clean: flat albedos lit by the day/night model, cream edge
 * lines on every part, procedural facade detail (window grids with randomly lit windows at night, brick / concrete /
 * metal / timber modulated by the CC0 detail atlas via box UVs, fresnel sky sheen on glass), the brand's room art in
 * the display windows, the brand sign plate on the fascia + rooftop billboard, small neon signs from an extras atlas.
 *
 * Per-building state lives in a tiny float texture (uState, cap x 3): row 0 hover, build, gold, dim · row 1 ghost,
 * flash, base y, top height · row 2 art ready, 0, slot, 0. Vote growth / hover / ghost / dim / construction
 * only touch that texture; the part attributes are rewritten only when a building's shape changes.
 *
 * Instance attributes: instanceMatrix (centre, size, rotation), aPart (mat, p1, p2, p3 | taper for cylinders),
 * aCol (rgb, LOD detail level), aSlot (building slot). Geometry attribute aCyl = 1 on the cylinder mesh.
 */
import { SEASON_GLSL } from "../../season/uniforms";

export const STORE_VERT = /* glsl */ `
attribute vec4 aPart;
attribute vec4 aCol;
attribute float aSlot;
attribute float aCyl;
uniform sampler2D uState;
uniform float uTime;
uniform float uLift;
uniform float uReveal;
uniform float uFocus;
uniform float uCutIdx;
uniform float uFocusDist;   // metres per CSS px at the focus x 1000 (zoom LOD)
uniform vec2 uLod;          // detail 1 hidden beyond x, detail 2 beyond y
varying vec3 vLocal;
varying vec3 vSize;
varying vec3 vNormalW;
varying vec3 vLocalN;
varying vec3 vWorld;
varying float vB;           // height above the building's ground (m)
varying vec4 vS0;
varying vec4 vS1;
varying vec4 vS2;
varying vec4 vPart;
varying vec3 vCol;
varying float vCyl;
varying float vFocus;
varying float vCut;
flat varying vec2 vSeed;     // per part, constant (hash inputs must not carry interpolation noise)
void main() {
  int s = int(aSlot + 0.5);
  vSeed = vec2(fract(aSlot * 0.6180339 + float(gl_InstanceID) * 0.1234567), fract(aSlot * 0.4142136 + float(gl_InstanceID) * 0.7071068));
  vec4 s0 = texelFetch(uState, ivec2(s, 0), 0);
  vec4 s1 = texelFetch(uState, ivec2(s, 1), 0);
  vS2 = texelFetch(uState, ivec2(s, 2), 0);
  float det = aCol.w;
  bool hide = (det > 0.5 && uFocusDist > uLod.x) || (det > 1.5 && uFocusDist > uLod.y);
  vec3 pos = position;
  if (aCyl > 0.5 && position.y > 0.0) pos.xz *= aPart.w;
  vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vLocal = pos * size;
  vSize = size;
  vec4 wp = modelMatrix * instanceMatrix * vec4(pos, 1.0);
  vB = wp.y - s1.z;
  wp.y += s0.x * uLift;
  vWorld = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * (normal / max(size * size, vec3(1e-6))));
  vLocalN = normal;
  // entry reveal: each brand builds with the scan line (staggered by slot), like the blocks
  float st = 0.6 + 0.2 * fract(aSlot * 0.618);
  s0.y = min(s0.y, clamp((uReveal - st) / 0.13, 0.0, 1.0));
  vS0 = s0;
  vS1 = s1;
  vPart = aPart;
  vCol = aCol.rgb;
  vCyl = aCyl;
  vFocus = float(abs(aSlot - uFocus) < 0.5);
  vCut = float(abs(aSlot - uCutIdx) < 0.5);
  gl_Position = hide ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * wp;
}
`;

export const STORE_FRAG = /* glsl */ `
${SEASON_GLSL}
uniform float uTime;
uniform float uGain;
uniform float uDetail;      // 0 low tier: no texture detail
uniform float uK;           // metres scale (cell / 40)
uniform vec3 uOutline;
uniform vec3 uGold;
uniform vec3 uActive;
uniform vec3 uCanvas;
uniform vec3 uShadow;
uniform float uCutY;
uniform sampler2D uTex;     // CC0 detail atlas: R brick, G concrete, B metal, A timber (grey, 0.5 = neutral)
uniform sampler2D uArt;     // room art crops (display windows), uArtGrid = cols, rows
uniform vec2 uArtGrid;
uniform sampler2D uSign;    // the rooftop sign atlas (brand plate: logo + name)
uniform vec2 uSignGrid;     // cols, rows
uniform float uSignOn;      // the sign atlas is drawn
uniform sampler2D uExtra;   // small signs (ON AIR, OPEN, ...), 2 x 8 slots of 4:1
uniform vec4 uDayLight;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uAmbCol;
varying vec3 vLocal;
varying vec3 vSize;
varying vec3 vNormalW;
varying vec3 vLocalN;
varying vec3 vWorld;
varying float vB;
varying vec4 vS0;
varying vec4 vS1;
varying vec4 vS2;
varying vec4 vPart;
varying vec3 vCol;
varying float vCyl;
varying float vFocus;
varying float vCut;
flat varying vec2 vSeed;

float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 sunlit(vec3 albedo, vec3 n) {
  float l = clamp(dot(n, uSunDir) * 0.85 + 0.15, 0.0, 1.0);
  return albedo * (uAmbCol * (0.62 + 0.38 * n.y) + uSunCol * l);
}
/* toon: quantise the sun term a little so faces read as flat planes */
vec3 toonlit(vec3 albedo, vec3 n) {
  float l = clamp(dot(n, uSunDir) * 0.85 + 0.15, 0.0, 1.0);
  l = mix(l, floor(l * 4.0 + 0.5) / 4.0, 0.55);
  return albedo * (uAmbCol * (0.62 + 0.38 * n.y) + uSunCol * l);
}

void main() {
  float hover = vS0.x;
  float build = vS0.y;
  float gold = vS0.z;
  float dim = vS0.w;
  float ghost = vS1.x;
  float flash = vS1.y;
  float topH = max(vS1.w, 0.01);
  float mat = floor(vPart.x + 0.5);
  float night = 1.0 - uDayLight.x;
  float lights = uDayLight.z;     // window lights (on at dusk, staggered)

  if (vCut > 0.5 && vWorld.y > uCutY) discard;

  vec3 n = normalize(vNormalW);
  vec3 v = normalize(cameraPosition - vWorld);
  float fres = pow(1.0 - abs(dot(n, v)), 2.2);
  float isTop = step(0.6, n.y);
  float isSide = 1.0 - step(0.6, abs(n.y));
  vec3 ln = vLocalN;
  bool front = ln.z > 0.5 && vCyl < 0.5;

  /* ---- edges: distance to the part's nearest edge (cream outline) ---- */
  float edge = 0.0;
  float ew = clamp(0.012 * min(vSize.x, vSize.z), 0.05 * uK, 0.22 * uK);
  if (vCyl < 0.5) {
    vec3 d = vec3(vSize.x * 0.5 - abs(vLocal.x), vSize.y * 0.5 - abs(vLocal.y), vSize.z * 0.5 - abs(vLocal.z));
    float mn = min(d.x, min(d.y, d.z));
    float mx = max(d.x, max(d.y, d.z));
    float mid = d.x + d.y + d.z - mn - mx;
    float aa = fwidth(mid) * 1.2 + 1e-4;
    edge = 1.0 - smoothstep(ew - aa, ew + aa, mid);
  } else {
    float dy = vSize.y * 0.5 - abs(vLocal.y);
    float aa = fwidth(dy) * 1.2 + 1e-4;
    edge = (1.0 - smoothstep(ew - aa, ew + aa, dy)) * isSide;
  }

  /* ---- box UVs in world metres (continuous across parts) ---- */
  vec2 wuv = isTop > 0.5 || abs(n.y) > 0.6 ? vWorld.xz : (abs(n.x) > abs(n.z) ? vec2(vWorld.z, vB) : vec2(vWorld.x, vB));
  // face-local horizontal coordinate (centred) + half width, for window layouts
  float u = abs(ln.x) > 0.5 ? vLocal.z : vLocal.x;
  float halfW = abs(ln.x) > 0.5 ? vSize.z * 0.5 : vSize.x * 0.5;

  vec3 alb = vCol;           // day albedo
  vec3 emit = vec3(0.0);     // night light (scaled by night + gain)
  vec3 dayEmit = vec3(0.0);  // light that stays by day (signs, neon)
  float nightK = 0.2;        // night body brightness factor
  float alpha = 1.0;
  float lineK = 1.0;         // edge line strength

  if (mat < 0.5) {
    /* ================= WALL ================= */
    float wall = floor(vPart.y + 0.5);
    float pat = floor(vPart.z + 0.5);
    float wStart = vPart.w;
    vec4 tx = uDetail > 0.5 ? texture2D(uTex, wuv / (wall < 0.5 ? 3.2 : wall > 4.5 ? 3.0 : wall > 2.5 ? 4.5 : 7.0)) : vec4(0.5);
    float det = wall < 0.5 ? tx.r : wall < 1.5 ? tx.g : wall < 2.5 ? 0.5 + (tx.b - 0.5) * 0.3 : wall < 3.5 ? tx.b : wall < 4.5 ? 0.5 + (tx.g - 0.5) * 0.45 : tx.a;
    alb *= 0.72 + 0.56 * det;
    // metal cladding: vertical panel seams
    if (wall > 2.5 && wall < 3.5 && isSide > 0.5) {
      float q = u / 1.4;
      float sw = fwidth(q);
      float seam = (1.0 - smoothstep(0.0, sw * 1.5, abs(fract(q) - 0.5) - 0.47)) * (1.0 - smoothstep(0.2, 0.5, sw));
      alb *= 1.0 - seam * 0.25;
    }
    nightK = wall > 1.5 && wall < 2.5 ? 0.11 : 0.15;
    if (isTop > 0.5) {
      // roofs: light gravel / membrane by day, dark by night
      alb = mix(vec3(0.62, 0.62, 0.6), alb, 0.25) * (0.8 + 0.4 * tx.g);
      nightK = 0.14;
    } else if (isSide > 0.5 && vB > wStart && abs(pat - 5.0) > 0.5) {
      // ---- upper-floor windows ----
      float S = 3.7 * uK;
      float yy = vB - wStart;
      float row = floor(yy / S);
      float fy = fract(yy / S);
      float win = 0.0;
      float frame = 0.0;
      vec2 cid = vec2(0.0);
      float margin = 1.1 * uK;
      float inside = step(abs(u), halfW - margin);
      if (pat < 0.5) {            // punched
        float cw = 3.3 * uK;
        float q = u / cw;
        float fx = fract(q + 0.5);
        cid = vec2(floor(q + 0.5), row);
        win = step(abs(fx - 0.5), 0.27) * step(0.24, fy) * step(fy, 0.86);
        frame = step(abs(fx - 0.5), 0.31) * step(0.18, fy) * step(fy, 0.9) * (1.0 - win);
      } else if (pat < 1.5) {     // ribbon
        cid = vec2(floor(u / (1.8 * uK)), row);
        win = step(0.3, fy) * step(fy, 0.86);
        // thin mullions at the cell edges (x = distance from the cell centre, 0 .. 0.9 m)
        float mx = abs(fract(u / (1.8 * uK)) - 0.5) * 1.8 * uK;
        float mull = smoothstep(0.8 * uK - fwidth(u), 0.8 * uK + fwidth(u), mx);
        frame = mull * win;
        win *= 1.0 - mull;
      } else if (pat < 2.5) {     // curtain wall
        float q = u / (1.6 * uK);
        cid = vec2(floor(q), row);
        float mx = abs(fract(q) - 0.5) * 1.6 * uK;
        float mw = fwidth(q) * 1.6 * uK * 1.5 + 0.05 * uK;
        float mull = smoothstep(0.72 * uK - mw, 0.72 * uK, mx);
        float spandrel = 1.0 - step(0.16, fy);
        win = (1.0 - mull) * (1.0 - spandrel);
        frame = max(mull, spandrel * 0.6);
        inside = 1.0;
      } else if (pat < 3.5) {     // tall arched (two storeys)
        float cw = 4.2 * uK;
        float q = u / cw;
        float fx = fract(q + 0.5) - 0.5;
        float S2 = S * 2.0;
        float fy2 = fract(yy / S2);
        cid = vec2(floor(q + 0.5), floor(yy / S2));
        float hw = 0.22;
        float body = step(abs(fx), hw) * step(0.12, fy2) * step(fy2, 0.72);
        vec2 ac = vec2(fx / hw, (fy2 - 0.72) * S2 / (hw * cw));
        float arch = step(0.72, fy2) * step(length(ac), 1.0);
        win = max(body, arch);
        float bodyF = step(abs(fx), hw + 0.04) * step(0.09, fy2) * step(fy2, 0.72);
        vec2 acF = vec2(fx / (hw + 0.04), (fy2 - 0.72) * S2 / ((hw + 0.04) * cw));
        frame = max(bodyF, step(0.72, fy2) * step(length(acF), 1.0)) * (1.0 - win);
      } else if (pat < 4.5) {     // factory grid
        float cw = 4.6 * uK;
        float q = u / cw;
        float fx = fract(q + 0.5) - 0.5;
        cid = vec2(floor(q + 0.5), row);
        float w0 = step(abs(fx), 0.4) * step(0.14, fy) * step(fy, 0.9);
        vec2 pq = vec2((fx + 0.4) / 0.8 * 3.0, (fy - 0.14) / 0.76 * 3.0);
        vec2 pf = abs(fract(pq) - 0.5);
        float bars = step(0.42, max(pf.x, pf.y));
        win = w0 * (1.0 - bars);
        frame = w0 * bars + step(abs(fx), 0.44) * step(0.1, fy) * step(fy, 0.93) * (1.0 - w0);
      } else {                    // vertical fins: tall glass between fins
        float q = u / (1.2 * uK);
        cid = vec2(floor(q), row);
        win = step(0.12, fy) * step(fy, 0.95);
        frame = 1.0 - win;
      }
      win *= inside;
      frame *= inside;
      // glass: dark reflective by day (sky sheen), lit at night (warm gold or cool teal, random per window)
      float hs = h21(cid + vSeed * 37.0);
      float hs2 = h21(cid * 1.7 + vSeed.yx * 23.0 + vec2(11.0, 0.0));
      float slow = h21(cid + floor(uTime / 37.0 + hs * 9.0));
      float onP = 0.5;
      float lit = step(onP, hs) * step(0.08, slow) * step(mix(hs2, hs, 0.4) * 0.98, lights * 1.02);
      vec3 warm = mix(uGold, vec3(1.0, 0.86, 0.62), 0.4);
      vec3 cool = mix(uActive, uOutline, 0.35);
      vec3 litCol = mix(warm, cool, step(0.68, hs2)) * (0.42 + 0.38 * hs2);
      vec3 sky = mix(vec3(0.24, 0.3, 0.36), uAmbCol * 1.15, 0.5 + 0.5 * fres);
      vec3 glassDay = mix(vec3(0.16, 0.2, 0.25), sky, 0.35 + 0.5 * fres);
      alb = mix(alb, glassDay, win);
      alb = mix(alb, vec3(0.9, 0.88, 0.84) * (wall > 1.5 && wall < 2.5 ? 0.55 : 1.0), frame * 0.6);
      emit += litCol * lit * win * uGain;
      emit += vec3(0.04, 0.06, 0.08) * win * (1.0 - lit) * fres;
      nightK = mix(nightK, 0.09, win);
    }
  } else if (mat < 1.5) {
    /* ================= DISPLAY WINDOW: the brand's room art behind glass ================= */
    if (front) {
      vec2 q = vec2(vLocal.x / vSize.x + 0.5, vLocal.y / vSize.y + 0.5);
      // arched top
      if (vPart.z > 0.5) {
        float ar = vSize.x * 0.5 / vSize.y;
        vec2 ac = vec2((q.x - 0.5) * 2.0, (q.y - (1.0 - ar)) / ar);
        if (q.y > 1.0 - ar && length(ac) > 1.0) { alb = vCol; nightK = 0.25; }
      }
      float mullN = floor(vPart.y + 0.5);
      float fr = 0.0;
      float fwq = fwidth(q.x) * 1.5;
      for (int i = 1; i <= 3; i++) {
        if (float(i) > mullN) break;
        fr = max(fr, 1.0 - smoothstep(0.0, 0.012 + fwq, abs(q.x - float(i) / (mullN + 1.0))));
      }
      float border = 1.0 - step(0.035, q.x) * step(q.x, 0.965) * step(0.05, q.y) * step(q.y, 0.95);
      // the art: left window shows the left half of the room, right window the right half (one wide glimpse)
      vec2 aq = vec2(vPart.w * 0.5 + q.x * 0.5, q.y); // vPart.w = side (0 left, 1 right)
      float aslot = floor(vS2.z + 0.5);
      vec2 cell = vec2(mod(aslot, uArtGrid.x), floor(aslot / uArtGrid.x));
      vec2 auv = vec2((cell.x + aq.x) / uArtGrid.x, 1.0 - (cell.y + 1.0 - aq.y) / uArtGrid.y);
      vec3 art = vS2.x > 0.5 ? texture2D(uArt, auv).rgb : mix(vec3(0.18, 0.16, 0.14), uGold * 0.5, smoothstep(0.1, 0.9, q.y) * 0.5);
      // interior glow: warm light from the ceiling, the floor a touch darker
      vec3 interior = art * (0.7 + 0.35 * smoothstep(0.0, 1.0, q.y));
      vec3 glassDay = mix(interior * 0.55, uAmbCol * 1.2, 0.18 + 0.45 * fres);
      alb = glassDay;
      emit = interior * (0.75 + 0.1 * sin(uTime * 0.7 + vS1.z)) * uGain;
      dayEmit = interior * 0.25;
      nightK = 0.0;
      float f = max(fr, border);
      alb = mix(alb, vCol, f);
      emit *= 1.0 - f;
      dayEmit *= 1.0 - f;
      nightK = mix(0.0, 0.3, f);
      lineK = 0.6;
    } else { alb = vCol; nightK = 0.25; }
  } else if (mat < 2.5) {
    /* ================= DOOR ================= */
    float dt = floor(vPart.y + 0.5);
    if (front) {
      vec2 q = vec2(vLocal.x / vSize.x + 0.5, vLocal.y / vSize.y + 0.5);
      if (dt > 1.5 && dt < 2.5) {
        // roll-up shutter (half open: lit workshop below)
        float open = step(q.y, 0.42);
        float rib = abs(fract(q.y * 14.0) - 0.5);
        alb = mix(vec3(0.55, 0.57, 0.6) * (0.85 + 0.3 * rib), vec3(0.2, 0.18, 0.16), open);
        emit = mix(vec3(0.0), uGold * 0.35, open) * uGain;
        nightK = mix(0.22, 0.0, open);
      } else {
        float split = dt > 0.5 && dt < 1.5 ? 1.0 - smoothstep(0.0, 0.02, abs(q.x - 0.5)) : 0.0;
        float fr = 1.0 - step(0.06, q.x) * step(q.x, 0.94) * step(q.y, 0.94);
        float bar = step(abs(q.y - 0.5), 0.025) * step(0.12, q.x) * step(q.x, 0.88);
        vec3 glass = mix(vec3(0.12, 0.14, 0.17), uAmbCol, 0.25 * fres);
        vec3 inner = dt > 2.5 ? vCol * 0.85 : glass;
        float f = max(max(fr, split), bar);
        alb = mix(inner, dt > 2.5 ? vCol * 1.15 : vec3(0.85, 0.83, 0.8), f);
        emit = (dt > 2.5 ? vec3(0.0) : uGold * 0.3 * (1.0 - f)) * uGain;
        nightK = mix(0.05, 0.3, f);
      }
    } else { nightK = 0.25; }
  } else if (mat < 3.5) {
    /* ================= TRIM (pilasters, cornices, columns, frames) ================= */
    vec4 tx = uDetail > 0.5 ? texture2D(uTex, wuv / 5.0) : vec4(0.5);
    alb *= 0.86 + 0.28 * tx.g;
    nightK = 0.26;
  } else if (mat < 4.5 || (mat > 10.5 && mat < 11.5)) {
    /* ================= FASCIA / ROOFTOP BILLBOARD: the brand's sign plate ================= */
    alb = uCanvas * 1.2;
    nightK = 1.0;
    if (front) {
      vec2 q = vec2(vLocal.x / vSize.x + 0.5, vLocal.y / vSize.y + 0.5);
      float slot = floor(vS2.z + 0.5);
      vec2 cell = vec2(mod(slot, uSignGrid.x), floor(slot / uSignGrid.x));
      // the plate region of the sign slot (no legs): v 0.164 .. 0.969 of the slot, u 0.01 .. 0.99
      vec2 pq = vec2(0.0098 + q.x * 0.9804, 0.164 + q.y * 0.805);
      vec2 suv = vec2((cell.x + pq.x) / uSignGrid.x, 1.0 - (cell.y + 1.0 - pq.y) / uSignGrid.y);
      vec4 t = uSignOn > 0.5 ? texture2D(uSign, suv) : vec4(0.0);
      // fallback until the atlas is drawn: dark plate with a gold frame
      float fb = 1.0 - step(0.02, q.x) * step(q.x, 0.98) * step(0.06, q.y) * step(q.y, 0.94);
      vec3 plate = mix(uCanvas * 1.1, uGold * 0.85, fb * (1.0 - step(0.5, uSignOn)));
      vec3 c = mix(plate, t.rgb, t.a);
      float lum = dot(t.rgb, vec3(0.33));
      alb = c;
      dayEmit = c * 0.35;
      emit = c * (0.55 + 0.55 * step(0.35, lum) * t.a) * uGain;
      nightK = 0.0;
      lineK = 0.35;
      // billboard: a slow light sweep across the plate
      if (mat > 10.5) emit += uOutline * 0.08 * pow(max(0.0, sin(q.x * 3.14 - uTime * 0.8 + vS1.z)), 24.0) * uGain;
    }
  } else if (mat < 5.5) {
    /* ================= AWNING / PARASOL: stripes in the brand colour + cream ================= */
    float stripes = floor(vPart.y + 0.5);
    float xq = vCyl > 0.5 ? atan(vLocal.z, vLocal.x) / 6.2832 * 12.0 : (vLocal.x / vSize.x + 0.5) * max(stripes, 1.0);
    float st = stripes > 0.5 || vCyl > 0.5 ? step(0.5, fract(xq)) : 0.0;
    alb = mix(vCol, vec3(0.95, 0.93, 0.88), st * 0.85);
    // scalloped valance on the front edge (darker teeth)
    if (vPart.z > 0.5 && front) alb *= 0.85;
    nightK = 0.32;
    emit = alb * 0.05 * uGain; // lit from the shop below
  } else if (mat < 6.5) {
    /* ================= NEON / LED ================= */
    float p = 0.88 + 0.12 * sin(uTime * (vPart.y > 1.5 ? 4.5 : 1.6) + vS1.z * 0.7 + vWorld.x * 0.05);
    if (vPart.y > 1.5) p = 0.5 + 0.5 * step(0.0, sin(uTime * 3.0 + vS1.z)); // beacon blink
    alb = vCol * 1.1;
    emit = vCol * (1.2 * p) * uGain;
    dayEmit = vCol * 0.3;
    nightK = 0.2;
    lineK = 0.0;
  } else if (mat < 7.5 || mat > 12.5) {
    /* ================= METAL (rooftop plant, canopies, dishes) / SOLAR ================= */
    vec4 tx = uDetail > 0.5 ? texture2D(uTex, wuv / 3.0) : vec4(0.5);
    alb *= 0.8 + 0.4 * tx.b;
    if (vPart.y > 0.5 && vPart.y < 1.5 && isSide > 0.5) alb *= 0.85 + 0.15 * step(0.5, fract(u / (0.5 * uK))); // louvres
    if (vPart.y > 2.5 && isTop > 0.5) {
      // sawtooth roof glazing: the steep faces are glass
      alb = mix(alb, vec3(0.3, 0.38, 0.44), 0.6);
      emit = uGold * 0.12 * uGain;
    }
    if (mat > 12.5) {
      vec2 g = abs(fract(vec2(vLocal.x, vLocal.z) / (1.2 * uK)) - 0.5);
      alb = mix(vCol, vec3(0.75, 0.8, 0.85), step(0.44, max(g.x, g.y)) * isTop);
    }
    // a soft sheen on metal by day
    alb += uAmbCol * fres * 0.12;
    nightK = 0.24;
  } else if (mat < 8.5) {
    /* ================= GREEN (gardens, trees, planters) ================= */
    float nz = h21(floor(vWorld.xz * 1.3)) * 0.25 + h21(floor(vWorld.xz * 0.5 + vec2(3.0))) * 0.2;
    alb *= 0.8 + nz;
    nightK = 0.16;
  } else if (mat < 9.5) {
    /* ================= TIMBER ================= */
    vec4 tx = uDetail > 0.5 ? texture2D(uTex, wuv / 2.6) : vec4(0.5);
    alb *= 0.72 + 0.56 * tx.a;
    if (vPart.y > 0.5) alb *= 0.9 + 0.1 * step(0.5, fract(vB / (0.45 * uK))); // tank staves
    nightK = 0.24;
  } else if (mat < 10.5) {
    /* ================= EXTRA SIGN (ON AIR, OPEN, ...) ================= */
    alb = uCanvas * 1.2;
    nightK = 1.0;
    if (front) {
      vec2 q = vec2(vLocal.x / vSize.x + 0.5, vLocal.y / vSize.y + 0.5);
      float slot = floor(vPart.y + 0.5);
      vec2 cell = vec2(mod(slot, 2.0), floor(slot / 2.0));
      vec2 euv = vec2((cell.x + q.x) / 2.0, 1.0 - (cell.y + 1.0 - q.y) / 8.0);
      float m = texture2D(uExtra, euv).r;
      float on = 0.9 + 0.1 * sin(uTime * 2.2 + vS1.z);
      vec3 c = mix(uCanvas * 1.15, vCol * 1.25, m);
      alb = c;
      emit = vCol * m * 1.25 * on * uGain;
      dayEmit = vCol * m * 0.45;
      nightK = 0.0;
      lineK = 0.4;
    }
  } else if (mat < 12.5) {
    /* ================= GLASS (railings, canopies) ================= */
    alb = mix(vec3(0.62, 0.74, 0.78), uAmbCol, 0.3);
    alpha = 0.35 + 0.35 * fres;
    emit = uActive * 0.05 * uGain;
    nightK = 0.25;
  }

  /* ---- light the albedo: night = dark toon body + emissive; day = toon sunlit model ---- */
  vec3 edgeCol = mix(uOutline, uGold, gold * 0.85);
  vec3 nightCol = alb * nightK * (0.55 + 0.45 * isTop) + uShadow * 0.05 + emit;
  nightCol += edgeCol * fres * 0.05;
  nightCol = mix(nightCol, edgeCol * 0.85 * uGain, edge * lineK * 0.85);
  vec3 dayCol = toonlit(alb, n) + dayEmit;
  dayCol = mix(dayCol, mix(edgeCol, uCanvas, 0.15), edge * lineK * 0.8);
  vec3 col = mix(nightCol, dayCol, uDayLight.x);
  // dusk: the window lights come on while the sun still lights the walls
  col += emit * uDayLight.x * lights * 0.45;

  // hover = Active teal on the lines + a teal sheen
  col = mix(col, uActive * (0.6 + edge), hover * 0.35 * max(edge, 0.25));
  // vote growth: the newest floor flashes
  float topFloor = smoothstep(topH - 14.0 * uK, topH - 10.0 * uK, vB) * (1.0 - step(topH, vB));
  col += edgeCol * flash * (0.5 * topFloor * isSide + 0.08);

  // construction: a scan line builds the storefront from the ground up; above it only a faint wire ghost
  float cut = build * topH;
  float scanBand = exp(-abs(vB - cut) / max(0.02 * topH + 0.06, 0.06));
  if (build < 0.999) {
    if (vB > cut) {
      float gh = edge * 0.35;
      if (gh < 0.02) discard;
      col = uActive * (0.6 + 0.4 * sin(uTime * 22.0 + vB * 3.0));
      alpha = gh * (0.35 + 0.65 * build);
    }
    col += uActive * scanBand * 1.2 * uGain;
    alpha = min(1.0, alpha + scanBand * 0.6);
  }

  // C-3 cut line (teal) where the room view slices the building open
  float cutLine = 0.0;
  if (vCut > 0.5) {
    float fwc = fwidth(vWorld.y) * 1.6 + 1e-4;
    cutLine = 1.0 - smoothstep(0.0, fwc, uCutY - vWorld.y);
  }
  // room view: the entered building turns into a faint shell so the room reads through it
  if (vFocus > 0.5) { if (edge < 0.05 && cutLine < 0.05) discard; alpha = edge * 0.35; col = edgeCol * edge; }
  col = mix(col, uActive * 1.1, cutLine);
  alpha = max(alpha, cutLine);

  // x-ray: a building in front of another brand keeps only its edges
  if (ghost > 0.01) {
    if (edge < 0.25 && ghost > 0.5) discard;
    col = mix(col, edgeCol * edge * 0.8, ghost);
    alpha = mix(alpha, edge * 0.45, ghost);
  }
  // filters / search: everything else dims
  col *= mix(1.0, 0.22, dim);
  alpha *= mix(1.0, 0.45, dim);

  gl_FragColor = vec4(col, alpha);
  float snowCap = isTop * step(0.999, build) * (1.0 - vFocus) * (1.0 - 0.8 * dim) * step(mat, 9.5) * (1.0 - step(5.5, mat) * step(mat, 6.5));
  gl_FragColor = seasonSnowCap(gl_FragColor, snowCap, 0.0, vWorld, 1.0, vec3(0.0));
}
`;

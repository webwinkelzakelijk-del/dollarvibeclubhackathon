/**
 * FLAGS — shaders. ONE instanced draw for every cloth, ONE for every pole (+ gold finial).
 *
 * Cloth vertex: a NX x NY grid (aG = (u along the flag from the pole, v down from the top), aIdx = particle index).
 *  - near flags (aPole.w >= 0): positions + normals from the cloth simulation (uSim: RGBA32F, 2 rows per slot,
 *    world offsets from the pole top, written by the CPU at render rate with 30 Hz step interpolation)
 *  - far flags (aPole.w < 0): a GPU approximation: travelling waves whose amplitude grows from the pole edge,
 *    sag at the fly end, gusts (per-flag phase) - analytic normals
 * Wind: uWind = (dir x, dir z, strength, gust phase). Day / night from the map's shared uDayLight / uSunDir (C-10)
 * when present. Toon shading (3 steps along the folds), cream hem at the pole, a thin gold trim. Content (colour
 * + logo + text) from one atlas; the back side flips u so logos and text always read the right way.
 */
export const CLOTH_VERT = /* glsl */ `
attribute vec2 aG;
attribute float aIdx;
attribute vec4 aPole;   // pole top (world) xyz, sim slot (-1 = shader waves)
attribute vec4 aFlag;   // atlas slot, flag height (m), visibility 0..1, seed 0..1
uniform sampler2D uSim;
uniform vec2 uSimSize;  // texture size (NP, slots * 2)
uniform vec4 uWind;
uniform float uFlagTime;
uniform float uVis;
uniform float uReveal;
uniform vec2 uNearHide; // camera distance: fully hidden below x, visible above y
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
varying float vA;
varying float vSlot;
varying float vShade;

void main() {
  vec3 top = aPole.xyz;
  float H = aFlag.y;
  float L = H * 1.6;
  float u = aG.x;
  float v = aG.y;
  vec3 W = normalize(vec3(uWind.x, 0.0, uWind.y));
  vec3 Z = vec3(-W.z, 0.0, W.x); // front side normal of a flat flag
  vec3 up = vec3(0.0, 1.0, 0.0);
  vec3 p;
  vec3 n;
  if (aPole.w >= 0.0) {
    float row = aPole.w * 2.0;
    vec2 tp = vec2((aIdx + 0.5) / uSimSize.x, (row + 0.5) / uSimSize.y);
    vec2 tn = vec2(tp.x, (row + 1.5) / uSimSize.y);
    p = top + texture2D(uSim, tp).xyz;
    n = normalize(texture2D(uSim, tn).xyz);
  } else {
    float t = uFlagTime;
    float sd = aFlag.w * 6.2831;
    float gust = 0.72 + 0.22 * sin(t * 0.63 + sd) + 0.12 * sin(t * 1.71 + sd * 1.7);
    float k = 6.2831 / (L * 0.85);
    float w = 5.2 * (0.85 + 0.3 * gust);
    float x = u * L * 0.93;
    float ph = k * x - w * t + sd;
    float A = H * 0.12 * pow(u, 1.15) * (0.7 + 0.4 * gust) * uWind.z;
    float off = A * (sin(ph) + 0.3 * sin(ph * 1.9 + v * 2.1));
    float dOff = A * k * (cos(ph) + 0.57 * cos(ph * 1.9 + v * 2.1)) + H * 0.14 * pow(u, 0.15) * sin(ph) * 0.0;
    float sag = H * 0.2 * u * u * (1.15 - 0.55 * gust * uWind.z);
    float y = -v * H - sag + A * 0.12 * sin(ph * 0.7 + v * 3.0);
    p = top + W * x + up * y + Z * off;
    vec3 T = normalize(W * 0.93 + Z * dOff - up * (2.0 * u * H * 0.2 / L));
    n = normalize(cross(T, up));
  }
  vN = n;
  vUv = vec2(u, v);
  vSlot = aFlag.x;
  float camD = distance(cameraPosition, top);
  float built = smoothstep(0.82, 0.98, uReveal);
  vA = aFlag.z * uVis * built * smoothstep(uNearHide.x, uNearHide.y, camD);
  vV = normalize(cameraPosition - p);
  // soft self-shadow towards the pole + bottom (cheap ambient occlusion of a hanging cloth)
  vShade = 1.0 - 0.1 * (1.0 - smoothstep(0.0, 0.25, u)) - 0.06 * v;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  if (vA < 0.004) mv.z = 1.0; // hidden: push behind the camera (clipped)
  gl_Position = projectionMatrix * mv;
}
`;

export const CLOTH_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uRows;
uniform float uCols;
uniform float uHemU;
uniform vec4 uDay;      // C-10 uDayLight: x day, y dusk, z lights, w glow gain
uniform vec3 uSun;      // direction to the sun (day)
uniform vec3 uCream;
uniform vec3 uGold;
uniform float uGain;
uniform float uFlat;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
varying float vA;
varying float vSlot;
varying float vShade;

void main() {
  if (vA < 0.01) discard;
  bool front = gl_FrontFacing;
  vec3 n = normalize(front ? vN : -vN);
  float u = vUv.x;
  float v = vUv.y;
  // content: the back side flips u (print on both sides, logos read the right way)
  float uc = front ? u : 1.0 - u;
  // keep the content clear of the hem (hem side mirrors with the flip)
  float col = mod(vSlot, uCols);
  float row = floor(vSlot / uCols);
  vec2 inset = vec2(1.5 / 512.0, 1.5 / 320.0);
  vec2 cuv = clamp(vec2(uc, v), inset, 1.0 - inset);
  vec3 base = texture2D(uMap, vec2((col + cuv.x) / uCols, 1.0 - (row + cuv.y) / uRows)).rgb;
  // cream hem (sleeve) at the pole and a thin gold trim on the free edges
  float aa = fwidth(u) * 1.2;
  float aav = fwidth(v) * 1.2;
  float hem = 1.0 - smoothstep(uHemU - aa, uHemU + aa, u);
  base = mix(base, uCream * 0.92, hem);
  float stitch = (1.0 - smoothstep(0.0, aa * 1.5, abs(u - uHemU * 0.55))) * 0.25;
  base *= 1.0 - stitch * hem;
  float trimW = 0.022;
  float trim = max(1.0 - smoothstep(trimW - aav, trimW + aav, v), smoothstep(1.0 - trimW - aav, 1.0 - trimW + aav, v));
  trim = max(trim, smoothstep(1.0 - trimW * 0.7 - aa, 1.0 - trimW * 0.7 + aa, u));
  trim *= 1.0 - hem;
  base = mix(base, uGold, trim * 0.85);

  // toon light: 3 steps along the folds (sun by day, a cool moon + warm roof floodlight by night)
  float day = uDay.x;
  vec3 L = normalize(mix(vec3(-0.35, 0.75, 0.45), uSun, day));
  float d = dot(n, L);
  float band = uFlat > 0.5 ? 0.82 : (d > 0.42 ? 1.0 : (d > -0.05 ? 0.8 : 0.62));
  // fold ink: faces turned edge-on to the eye darken a touch (reads like hand-inked creases)
  float edge = 1.0 - abs(dot(n, normalize(vV)));
  float ink = uFlat > 0.5 ? 0.0 : smoothstep(0.55, 0.95, edge) * 0.22;
  vec3 c = base * band * vShade * (1.0 - ink);
  float night = 1.0 - day;
  // night: the flag is floodlit from the roof (warm, strongest low on the cloth), never glowing
  c *= mix(0.74 + 0.16 * (1.0 - v) * 0.0 + 0.12 * v, 1.0, day);
  c += base * uGold * 0.10 * night * (0.4 + 0.6 * v) * uDay.z;
  c *= uGain;
  gl_FragColor = vec4(c, vA);
  #include <colorspace_fragment>
}
`;

/* Poles: merged geometry (slim 6-sided cylinder + a gold finial ball), instanced. aPart: 0 pole, 1 finial.
 * Stays at least ~1.2 px wide (finial ~3 px) however far the camera is, so it never shimmers into gaps. */
export const POLE_VERT = /* glsl */ `
attribute float aPart;
attribute vec4 aBase;   // pole foot (world) xyz, pole height (m)
attribute vec4 aPoleV;  // visibility 0..1, radius (m)
uniform float uVis;
uniform float uReveal;
uniform float uViewportH;
uniform vec2 uNearHide;
varying float vA;
varying float vPart;
varying vec3 vN;
varying float vY;
void main() {
  vec3 foot = aBase.xyz;
  float H = aBase.w;
  vec3 topP = foot + vec3(0.0, H, 0.0);
  vec4 c = viewMatrix * vec4(foot + vec3(0.0, H * 0.5, 0.0), 1.0);
  float wpp = -c.z * 2.0 / (projectionMatrix[1][1] * uViewportH);
  float r = max(aPoleV.y, wpp * 0.6);
  vec3 p;
  if (aPart < 0.5) {
    // unit cylinder: xz radius 1, y 0..1
    p = foot + vec3(position.x * r, position.y * H, position.z * r);
  } else {
    float fr = max(aPoleV.y * 2.6, wpp * 1.5);
    p = topP + vec3(position.x * fr, position.y * fr + fr * 0.6, position.z * fr);
  }
  vN = normal;
  vPart = aPart;
  vY = position.y;
  float camD = distance(cameraPosition, topP);
  vA = aPoleV.x * uVis * smoothstep(0.82, 0.98, uReveal) * smoothstep(uNearHide.x, uNearHide.y, camD);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  if (vA < 0.004) mv.z = 1.0;
  gl_Position = projectionMatrix * mv;
}
`;

export const POLE_FRAG = /* glsl */ `
uniform vec3 uCream;
uniform vec3 uGold;
uniform vec4 uDay;
uniform float uGain;
varying float vA;
varying float vPart;
varying vec3 vN;
varying float vY;
void main() {
  if (vA < 0.01) discard;
  vec3 n = normalize(vN);
  float side = 0.78 + 0.22 * clamp(dot(n, normalize(vec3(-0.6, 0.5, 0.4))) * 0.5 + 0.5, 0.0, 1.0);
  vec3 c = vPart < 0.5 ? uCream * side * mix(0.78, 0.95, uDay.x) : uGold * (0.82 + 0.18 * side);
  c *= uGain;
  gl_FragColor = vec4(c, vA);
  #include <colorspace_fragment>
}
`;

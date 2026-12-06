/**
 * H-2 — GLSL for the map. One shared uniform block (`createSharedUniforms`) drives everything:
 * time, camera focus (vignette), tile reveal, fog. H-3 can include HOLO_COMMON in its own
 * ShaderMaterials (and spread `shared` into its uniforms) so blocks reveal, fade and fog with the map.
 */
import * as THREE from "three";
import { CITY_HEX } from "./palette";
import { MAP_HALF } from "./district";
import { CLOUD_FIELD_GLSL } from "../clouds/glsl";
import { DN_GLSL, createDnUniforms, type DnUniforms } from "../daynight/glsl";

export const TILE = 300; // divides MAP_HALF: the reveal tiles end exactly at the slab rim
export const TILE_DROP = 70;

export type SharedUniforms = {
  uTime: THREE.IUniform<number>;
  uFocus: THREE.IUniform<THREE.Vector3>;
  uViewR: THREE.IUniform<number>;
  uReveal: THREE.IUniform<number>;
  uWorldR: THREE.IUniform<number>;
  uFogColor: THREE.IUniform<THREE.Color>;
  uFogNear: THREE.IUniform<number>;
  uFogFar: THREE.IUniform<number>;
  uTile: THREE.IUniform<number>;
  uDrop: THREE.IUniform<number>;
  uRoadGain: THREE.IUniform<number>;
  uViewportH: THREE.IUniform<number>;
  /** C-2 cursor light on the ground: x, z, radius (m), strength 0..1 */
  uCursor: THREE.IUniform<THREE.Vector4>;
  /**
   * C-10 day/night (src/features/holo/daynight): x = day (0 night .. 1 noon: how much the sunlit model replaces the
   * night glow), y = dusk warmth 0..1, z = window lights 0..1 (staggered on at dusk), w = glow gain (roads, traffic,
   * screens; 1 at night). Defaults = night = the original look, so a map without the day/night layer is unchanged.
   */
  uDayLight: THREE.IUniform<THREE.Vector4>;
  /** C-10: direction TO the sun (upper left of the default view), sun + ambient light colours (linear) */
  uSunDir: THREE.IUniform<THREE.Vector3>;
  uSunCol: THREE.IUniform<THREE.Color>;
  uAmbCol: THREE.IUniform<THREE.Color>;
  /** C-10: albedos of the lit (day) model: slab ground, ordinary buildings */
  uDayGround: THREE.IUniform<THREE.Color>;
  uDayBody: THREE.IUniform<THREE.Color>;
  /** C-10: soft window-light tint for room interiors (C-3 toon material multiplies by it; 1,1,1 = unchanged) */
  uRoomTint: THREE.IUniform<THREE.Color>;
  /** C-8 cloud field (clouds/glsl.ts): noise texture, params (z = ground shadow strength, 0 = off), wind, slab */
  uCloudTex: THREE.IUniform<THREE.Texture | null>;
  uCloud: THREE.IUniform<THREE.Vector4>;
  uCloudWind: THREE.IUniform<THREE.Vector4>;
  uCloudBox: THREE.IUniform<THREE.Vector4>;
} & DnUniforms; // D-1 maquette / neon sweep + sun shadow + ground AO (daynight/glsl.ts)

export function createSharedUniforms(): SharedUniforms {
  return {
    uTime: { value: 0 },
    uFocus: { value: new THREE.Vector3() },
    uViewR: { value: 2000 },
    uReveal: { value: 0 },
    uWorldR: { value: MAP_HALF },
    uFogColor: { value: new THREE.Color(CITY_HEX.void) },
    uFogNear: { value: 1500 },
    uFogFar: { value: 9000 },
    uTile: { value: TILE },
    uDrop: { value: TILE_DROP },
    uRoadGain: { value: 1 },
    uViewportH: { value: 900 },
    uCursor: { value: new THREE.Vector4(0, 0, 100, 0) },
    uDayLight: { value: new THREE.Vector4(0, 0, 1, 1) },
    uSunDir: { value: new THREE.Vector3(-0.55, 0.7, -0.45).normalize() },
    uSunCol: { value: new THREE.Color(CITY_HEX.outline) },
    uAmbCol: { value: new THREE.Color(CITY_HEX.shadows) },
    uDayGround: { value: new THREE.Color(CITY_HEX.shadows) },
    uDayBody: { value: new THREE.Color(CITY_HEX.shadows) },
    uRoomTint: { value: new THREE.Color(1, 1, 1) },
    uCloudTex: { value: null },
    uCloud: { value: new THREE.Vector4(1 / 2400, 0.5, 0, 1700) },
    uCloudWind: { value: new THREE.Vector4() },
    uCloudBox: { value: new THREE.Vector4(1500, 1850, MAP_HALF, 0) },
    ...createDnUniforms(),
  };
}

/** Shared GLSL: hash, tile reveal progress, atmosphere (vignette around focus + distance fog + district edge). */
export const HOLO_COMMON = /* glsl */ `
uniform float uTime;
uniform vec3 uFocus;
uniform float uViewR;
uniform float uReveal;
uniform float uWorldR;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uTile;
uniform float uDrop;
uniform float uRoadGain;
uniform float uViewportH;
uniform vec4 uCursor;
// C-10 day/night (see SharedUniforms)
uniform vec4 uDayLight;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uAmbCol;
uniform vec3 uDayGround;
uniform vec3 uDayBody;
${DN_GLSL}

/** C-10: an albedo under the day light: sky ambient (more on up-facing faces) + wrapped sun lambert */
vec3 holoSunlit(vec3 albedo, vec3 n) {
  float l = clamp(dot(n, uSunDir) * 0.85 + 0.15, 0.0, 1.0);
  float sky = 0.62 + 0.38 * n.y;
  return albedo * (uAmbCol * sky + uSunCol * l);
}

/** 0..1 soft falloff around the cursor's ground point (C-2 hover light) */
float holoCursor(vec2 xz) {
  vec2 d = (xz - uCursor.xy) / max(uCursor.z, 1.0);
  return exp(-dot(d, d) * 2.2) * uCursor.w;
}

float holoHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

/** 0..1 assembly progress of the reveal tile containing xz (centre first, staggered outwards). */
float holoTileProgress(vec2 xz) {
  vec2 id = floor(xz / uTile);
  vec2 c = (id + 0.5) * uTile;
  float d = clamp(length(c) / uWorldR, 0.0, 1.0);
  float delay = d * 0.62 + holoHash(id) * 0.18;
  return clamp((uReveal - delay) / 0.2, 0.0, 1.0);
}
float holoRise(float p) { float q = 1.0 - p; return 1.0 - q * q * q; }

/**
 * 1 = inside the district, 0 = past its rim: a soft rounded-square fade over the outer ~25 % (superellipse, so the
 * corners round off and no straight cut line shows from any angle). Every map layer fades through this.
 */
float holoEdge(vec3 wp) {
  vec2 q = abs(wp.xz) / max(uWorldR, 1.0);
  q *= q;
  float m = sqrt(sqrt(dot(q, q)));                 // (x^4 + z^4)^(1/4)
  float e = 1.0 - smoothstep(0.7, 0.97, m);
  return e * e * (3.0 - 2.0 * e);                  // eased twice: a long soft tail into the dark
}
/** vignette around the focus + distance fog (no district edge) */
float holoAtmosAir(vec3 wp) {
  float r = length(wp.xz - uFocus.xz) / max(uViewR, 1.0);
  float vig = 1.0 - smoothstep(0.22, 1.05, r);
  // C-10 day: clear air near the camera (a light edge falloff only); the distance fog keeps the horizon haze
  vig = mix(vig, 1.0 - 0.3 * smoothstep(0.7, 1.5, r), uDayLight.x);
  float fd = distance(cameraPosition, wp);
  float fog = 1.0 - smoothstep(uFogNear, uFogFar, fd);
  return vig * fog;
}
/** 1 = fully visible, 0 = lost in the dark (vignette around the focus, district edge fade, distance fog). */
float holoAtmos(vec3 wp) {
  return holoAtmosAir(wp) * holoEdge(wp);
}
`;

export const TERRAIN_VERT = /* glsl */ `
${HOLO_COMMON}
attribute vec2 aTile;
varying vec3 vWorld;
varying vec2 vLocal;
varying float vProg;
varying float vSkirt;
varying float vTileHash;
void main() {
  vec2 origin = aTile * uTile;
  vec3 w = vec3(origin.x + position.x * uTile, position.y * uDrop * 1.4, origin.y + position.z * uTile);
  float prog = holoTileProgress(origin + 0.5 * uTile);
  w.y -= (1.0 - holoRise(prog)) * uDrop;
  vWorld = w;
  vLocal = position.xz;
  vProg = prog;
  vSkirt = -position.y;
  vTileHash = holoHash(aTile + 3.7);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

export const TERRAIN_FRAG = /* glsl */ `
${HOLO_COMMON}
${CLOUD_FIELD_GLSL}
uniform sampler2D uData;
uniform float uMapHalf;
uniform float uTexel;
uniform vec3 uDeep;
uniform vec3 uLand;
uniform vec3 uGlow;
uniform vec3 uWater;
uniform float uContours;
uniform float uDetail;
uniform float uCell;
uniform float uCoreR;
// C-5 wet streets hook: a planar reflection (three Reflector style: texture + textureMatrix), 0 = off
uniform sampler2D uReflectTex;
uniform mat4 uReflectMatrix;
uniform float uWet;
// C-2 category sectors of the brand cluster: (start, end) clockwise from north (rad), tint index, 0
uniform vec4 uSectors[24];
uniform int uSectorN;
uniform float uClusterR;
uniform vec3 uTints[4];
varying vec3 vWorld;
varying vec2 vLocal;
varying float vProg;
varying float vSkirt;
varying float vTileHash;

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
float fineH(vec2 p) { return vn(p * 0.018) * 0.6 + vn(p * 0.047 + 7.0) * 0.28 + vn(p * 0.11 + 3.0) * 0.12; }

void main() {
  vec2 uv = vWorld.xz / (2.0 * uMapHalf) + 0.5;
  vec4 d = texture2D(uData, uv);
  float h = d.r;
  float hx = texture2D(uData, uv + vec2(uTexel, 0.0)).r - texture2D(uData, uv - vec2(uTexel, 0.0)).r;
  float hz = texture2D(uData, uv + vec2(0.0, uTexel)).r - texture2D(uData, uv - vec2(0.0, uTexel)).r;
  vec3 n = normalize(vec3(-hx * 9.0, 1.0, -hz * 9.0));
  float fh = 0.0;
  if (uDetail > 0.01) {
    // close-zoom micro relief: finite-difference normal of a small procedural heightfield
    fh = fineH(vWorld.xz);
    float fx = fineH(vWorld.xz + vec2(2.0, 0.0)) - fh;
    float fz = fineH(vWorld.xz + vec2(0.0, 2.0)) - fh;
    n = normalize(n + vec3(-fx, 0.0, -fz) * 9.0 * uDetail);
  }
  float lit = clamp(dot(n, normalize(vec3(-0.55, 0.7, -0.45))), 0.0, 1.0);

  // C-2: flat dark slab top (Canvas), the relief only as a whisper of shading
  vec3 col = uLand * (0.82 + 0.22 * lit + 0.08 * h);

  // faint contour lines (Shadows)
  float c = h * uContours;
  float fw = max(fwidth(c), 1e-4);
  float line = clamp(1.0 - abs(fract(c + 0.5) - 0.5) / fw, 0.0, 1.0);
  float water = smoothstep(0.42, 0.62, d.g);
  col += uDeep * line * 0.05 * (1.0 - water);
  // ground grid in Shadows: 40 m cells everywhere, 10 m sub-grid up close; fades before it aliases
  vec2 gc = vWorld.xz / uCell;
  vec2 gfw = fwidth(gc);
  vec2 gg = abs(fract(gc - 0.5) - 0.5) / max(gfw, vec2(1e-4));
  float grid = (1.0 - min(min(gg.x, gg.y), 1.0)) * (1.0 - smoothstep(0.08, 0.3, max(gfw.x, gfw.y)));
  vec2 sc = vWorld.xz / (uCell * 0.25);
  vec2 sfw = fwidth(sc);
  vec2 sg = abs(fract(sc - 0.5) - 0.5) / max(sfw, vec2(1e-4));
  float sub = (1.0 - min(min(sg.x, sg.y), 1.0)) * (1.0 - smoothstep(0.1, 0.35, max(sfw.x, sfw.y)));
  float cur = holoCursor(vWorld.xz) * (1.0 - water);
  col += uDeep * (grid * 0.16 + sub * 0.05) * (1.0 - water);
  col += uGlow * (cur * 0.045 + (grid * 0.5 + sub * 0.3) * cur * 0.35);
  if (uDetail > 0.01) {
    // plots on the room grid: faint outlines + slightly lifted fill
    vec2 f = fract(vWorld.xz / uCell) - 0.5;
    vec2 dd = abs(f) - (0.5 - 6.5 / uCell);
    float pd = max(dd.x, dd.y) * uCell;
    float pw = max(fwidth(pd), 0.05);
    float outline = 1.0 - smoothstep(0.0, pw * 1.5, abs(pd) - 0.2);
    float inside = 1.0 - smoothstep(-pw, pw, pd);
    float coreMask = 1.0 - smoothstep(uCoreR - 60.0, uCoreR + 10.0, length(vWorld.xz));
    float plaza = step(max(abs(vWorld.x), abs(vWorld.z)), uCell);
    col += uDeep * (outline * 0.22 + inside * 0.03) * coreMask * (1.0 - plaza) * uDetail;
  }

  // light pools from the road network
  col += uGlow * d.b * d.b * 0.03 * uRoadGain;

  // C-2 category sectors: a gentle tint on the ground of each category's slice of the brand cluster
  if (uSectorN > 0) {
    float rc = max(abs(vWorld.x), abs(vWorld.z));
    float inside = 1.0 - smoothstep(uClusterR - 4.0, uClusterR + 4.0, rc);
    if (inside > 0.001 && rc > uCell + 2.0) {
      float an = atan(vWorld.x, -vWorld.z);           // clockwise from north
      if (an < 0.0) an += 6.2831853;
      vec3 tint = vec3(0.0);
      float edgeL = 1.0;
      for (int i = 0; i < 24; i++) {
        if (i >= uSectorN) break;
        vec4 sc = uSectors[i];
        float a = an;
        if (a < sc.x) a += 6.2831853;
        if (a >= sc.x && a < sc.y) {
          int ti = int(sc.z);
          tint = ti == 0 ? uTints[0] : ti == 1 ? uTints[1] : ti == 2 ? uTints[2] : uTints[3];
          // thin radial boundary line at the sector edges (in metres along the arc)
          float d = min(a - sc.x, sc.y - a) * length(vWorld.xz);
          edgeL = smoothstep(0.0, max(fwidth(d) * 1.5, 0.4), d - 0.6);
        }
      }
      col += tint * 0.03 * inside;
      col += uDeep * (1.0 - edgeL) * 0.35 * inside;
    }
  }

  // C-5 wet streets: reflection strongest on the roads (baked road glow), with puddle noise and fresnel
  if (uWet > 0.001) {
    vec4 ruv = uReflectMatrix * vec4(vWorld, 1.0);
    vec3 refl = texture2DProj(uReflectTex, ruv).rgb;
    float roadW = smoothstep(0.05, 0.6, d.b);
    float puddle = smoothstep(0.45, 0.75, vn(vWorld.xz * 0.045 + 13.0));
    float fres = pow(1.0 - clamp(normalize(cameraPosition - vWorld).y, 0.0, 1.0), 3.0);
    col += refl * uWet * (0.15 + 0.85 * fres) * (0.25 * roadW + 0.55 * roadW * puddle + 0.08);
  }

  // water: darker, slow shimmer streaks
  float sh = sin(vWorld.x * 0.045 + vWorld.z * 0.012 + uTime * 0.9 + sin(vWorld.z * 0.02 + uTime * 0.4) * 3.0);
  sh = smoothstep(0.92, 1.0, sh) * (0.5 + 0.5 * sin(vWorld.z * 0.07 - uTime * 0.6));
  vec3 wcol = uWater * (0.8 + 0.2 * smoothstep(0.6, 1.0, d.g)) + uGlow * sh * 0.035;
  col = mix(col, wcol, water);

  // reveal tiles: per-tile tint, seams, landing flash (both calm down toward the district edge: no straight
  // tile lines inside the soft edge fade)
  float tileK = smoothstep(0.0, 0.6, holoEdge(vWorld));
  col *= 1.0 + (vTileHash * 0.12 - 0.06) * tileK;
  float e = min(min(vLocal.x, 1.0 - vLocal.x), min(vLocal.y, 1.0 - vLocal.y)) * uTile;
  float efw = fwidth(e) * 1.5;
  float seam = (1.0 - smoothstep(0.0, max(efw, 1.2), e)) * max(tileK, 1.0 - vProg);
  col *= 1.0 - seam * 0.55;
  float flash = sin(vProg * 3.14159);
  col += uGlow * (seam * 0.6 + 0.04) * flash * flash;

  // D-1 day: the slab top as a cream architectural base (engraved grid + contours, pale grey-blue water, soft AO,
  // the sun's shadow); the terminator sweeps it back to the night look above
  if (uDayLight.x > 0.001) {
    float nt = dnNight(vWorld.xz);
    if (nt < 0.999) {
      float landM = 1.0 - water;
      float sh = dnShadow(vWorld, vec3(0.0, 1.0, 0.0));
      float ao = dnAO(vWorld.xz);
      vec3 alb = uDayGround * (0.985 + 0.03 * vTileHash) * mix(1.0, ao, landM);
      float roadG = smoothstep(0.18, 0.55, d.b);
      alb *= 1.0 - 0.035 * roadG * landM;                       // roads: a shallow engraved groove
      vec3 wat = uDayGround * vec3(0.53, 0.64, 0.79);           // pale grey-blue (Shadows lifted toward Outline)
      wat *= 0.97 + 0.03 * smoothstep(0.6, 1.0, d.g) + sh * 0.0;
      alb = mix(alb, wat, water);
      vec3 dayc = dnLit(alb, normalize(mix(vec3(0.0, 1.0, 0.0), n, 0.35)), mix(sh, 1.0, water * 0.6));
      // ink engraving: contours (topographic model), the 40 m grid very faint, plots up close, the coastline
      float coast = 1.0 - smoothstep(0.0, max(fwidth(d.g), 1e-4) * 1.4, abs(d.g - 0.52));
      float ink = (line * 0.16 + grid * 0.05 + sub * 0.02) * landM + coast * 0.4;
      dayc = mix(dayc, DN_INK, clamp(ink, 0.0, 0.6));
      dayc += uGlow * sh * water * 0.012; // a whisper of shimmer
      col = mix(dayc, col, nt);
    }
    col += uGlow * dnLine(vWorld.xz) * 0.55 * (1.0 - water * 0.5); // the terminator itself (teal light on the ground)
  }

  // skirts (visible while tiles rise). Landed: dropped, else they show through the alpha edge fade as bright bands
  if (vSkirt > 0.001 && vProg > 0.999) discard;
  if (vSkirt > 0.001) col = uDeep * 0.35 + uGlow * 0.08 * (1.0 - vSkirt) * flash;

  // C-8: very soft drifting cloud shadows (off until the clouds mount; tiers 2+)
  col *= 1.0 - holoCloudShadow(vWorld.xz) * (1.0 - water * 0.5) * (1.0 - 0.45 * uDayLight.x); // softer by day
  col *= smoothstep(0.0, 0.55, vProg);
  // fog / vignette mix toward the haze; the district edge fades by alpha into whatever sky is behind (no slab cut)
  float a = holoAtmosAir(vWorld);
  float edge = holoEdge(vWorld);
  if (edge < 0.004) discard;
  gl_FragColor = vec4(mix(uFogColor, col, a * mix(0.6, 1.0, edge)), edge);
}
`;

export const ROAD_VERT = /* glsl */ `
${HOLO_COMMON}
attribute vec2 aNormal;
attribute vec4 aRoad; // class, along (m), core half width (m), seed
attribute float aSide;
varying float vAcross;
varying float vCore;
varying float vWpp;
varying float vEnergy;
varying vec4 vRoad;
varying vec3 vWorld;
uniform float uHalo;
uniform float uWidthScale;
void main() {
  vec3 c = vec3(position.x, 0.6, position.z);
  float prog = holoTileProgress(c.xz);
  c.y -= (1.0 - holoRise(prog)) * uDrop;
  vec4 cc = projectionMatrix * viewMatrix * vec4(c, 1.0);
  float wpp = cc.w * 2.0 / (projectionMatrix[1][1] * uViewportH);
  float core = aRoad.z * uWidthScale;
  float coreEff = clamp(core, 0.55 * wpp, 2.2 * wpp);
  float halo = coreEff * uHalo + 2.0 * wpp;
  vec3 w = c + vec3(aNormal.x, 0.0, aNormal.y) * halo * aSide;
  vAcross = aSide * halo;
  vCore = coreEff;
  vWpp = wpp;
  vEnergy = min(1.0, core / coreEff);
  vRoad = aRoad;
  vWorld = w;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

export const ROAD_FRAG = /* glsl */ `
${HOLO_COMMON}
uniform vec3 uCol0;
uniform vec3 uCol1;
uniform vec3 uCol2;
uniform vec3 uCol3;
uniform vec4 uClassGain;
uniform float uSweep;
varying float vAcross;
varying float vCore;
varying float vWpp;
varying float vEnergy;
varying vec4 vRoad;
varying vec3 vWorld;
void main() {
  float cls = vRoad.x;
  float d = abs(vAcross);
  float core = 1.0 - smoothstep(vCore - vWpp * 0.6, vCore + vWpp * 0.6, d);
  float glow = exp(-d / (vCore * 1.8 + vWpp * 1.5));
  vec3 col = cls < 0.5 ? uCol0 : cls < 1.5 ? uCol1 : cls < 2.5 ? uCol2 : uCol3;
  float gain = cls < 0.5 ? uClassGain.x : cls < 1.5 ? uClassGain.y : cls < 2.5 ? uClassGain.z : uClassGain.w;
  float I = core * 0.9 + glow * 0.22;
  // slow light sweeps along arterials and streets
  if (cls < 1.5 && uSweep > 0.0) {
    float period = cls < 0.5 ? 900.0 : 520.0;
    float s = fract((vRoad.y + vRoad.w * 131.0) / period - uTime * (cls < 0.5 ? 0.045 : 0.03));
    float pulse = smoothstep(0.0, 0.035, s) * (1.0 - smoothstep(0.035, 0.11, s));
    I += pulse * (core * 1.6 + glow * 0.7) * uSweep;
  }
  float prog = holoTileProgress(vWorld.xz);
  float a = holoAtmos(vWorld);
  float k = I * gain * mix(0.35, 1.0, vEnergy) * vEnergy * uRoadGain * smoothstep(0.35, 1.0, prog) * a;
  // D-1: premultiplied blending (alpha 0 = the additive night light). By day the road is an inked engraving: two
  // fine lines along its edges (one line where it is too thin) and a faint fill; the light returns behind the sweep
  float nt = uDayLight.x > 0.001 ? dnNight(vWorld.xz) : 1.0;
  float edgeL = 1.0 - smoothstep(vWpp * 0.35, vWpp * 1.1, abs(d - vCore));
  float fill = core * 0.18;
  float ia = clamp((edgeL * 0.42 + fill) * (cls < 0.5 ? 1.0 : cls < 1.5 ? 0.85 : 0.6), 0.0, 0.6) * a * smoothstep(0.35, 1.0, prog) * (1.0 - nt);
  gl_FragColor = vec4(col * k * nt + DN_INK * ia, ia);
}
`;

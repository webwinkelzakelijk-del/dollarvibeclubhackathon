/**
 * C-10 — the three looks of the city (NIGHT, DUSK/DAWN, DAY) in the brief palette and how the hour blends them.
 * Only derived tints of the five brief colours (Canvas, Outline, Signs, Active, Shadows): no other hues.
 *   night = today's Canvas #10151D city with teal / gold light (every value here reproduces the original look)
 *   day   = a bright misty version: pale Outline haze, Shadows buildings under a soft cream sun
 *   dusk  = warm Signs-gold sun glow, windows switching on, long low light
 * All colours are linear (THREE.Color from hex converts sRGB -> linear); nothing here allocates after module load.
 */
import * as THREE from "three";
import { CITY_HEX } from "../map/palette";

export type Look = {
  /** how much the sunlit model replaces the night glow */
  day: number;
  /** dusk warmth (flare tint, grade) */
  dusk: number;
  /** window lights 0..1 (staggered in the city shader) */
  lights: number;
  /** road / traffic / screen glow gain */
  glow: number;
  sun: THREE.Color;
  amb: THREE.Color;
  ground: THREE.Color;
  body: THREE.Color;
  /** haze = fog colour = the sky at the slab's horizon */
  fog: THREE.Color;
  /** the void straight down under the floating slab */
  deep: THREE.Color;
  /** sky glow + flare tint around the sun */
  glowCol: THREE.Color;
  /** flare strength 0..1 (dusk strongest), moon 0..1, stars 0..1 */
  flare: number;
  moon: number;
  stars: number;
  /** post grade (tiers 2+): multiply + exposure */
  grade: THREE.Color;
  exposure: number;
  /** C-8 cloud colours */
  cDark: THREE.Color;
  cMid: THREE.Color;
  cRim: THREE.Color;
  cUnder: THREE.Color;
  cSun: THREE.Color;
  /** C-3 room window tint */
  room: THREE.Color;
  /** post sun haze (aerial perspective toward the sun, tiers 2+): colour + strength */
  haze: THREE.Color;
  hazeK: number;
};

const hex = (h: number) => new THREE.Color(h);
const O = hex(CITY_HEX.outline);
const S = hex(CITY_HEX.shadows);
const G = hex(CITY_HEX.signs);
const A = hex(CITY_HEX.active);
const C = hex(CITY_HEX.canvas);
const V = hex(CITY_HEX.void);
const mix = (a: THREE.Color, b: THREE.Color, t: number, k = 1) => a.clone().lerp(b, t).multiplyScalar(k);
const mul = (a: THREE.Color, k: number) => a.clone().multiplyScalar(k);

export const NIGHT: Look = {
  day: 0,
  dusk: 0,
  lights: 1,
  glow: 1,
  sun: mul(O, 0.5),
  amb: S.clone(),
  ground: S.clone(),
  body: S.clone(),
  fog: V.clone(),
  deep: mul(V, 0.55),
  glowCol: mix(O, A, 0.25, 0.9),
  flare: 0,
  moon: 1,
  stars: 1,
  grade: new THREE.Color(1, 1, 1),
  exposure: 1,
  // = the C-8 night colours (clouds/index.ts)
  cDark: mul(C, 1.15),
  cMid: mul(S, 1.05),
  cRim: mul(O, 0.2),
  cUnder: mul(A, 0.05),
  cSun: mul(S, 0.5).add(mul(O, 0.035)),
  room: new THREE.Color(1, 1, 1),
  haze: mix(S, A, 0.2, 0.25),
  hazeK: 0,
};

export const DUSK: Look = {
  day: 0.62,
  dusk: 1,
  lights: 0.72,
  glow: 0.8,
  sun: mul(G, 1.2),
  amb: mix(S, C, 0.35, 0.75),
  ground: mix(S, C, 0.62, 0.78),
  body: mul(S, 1.3),
  fog: mix(C, S, 0.45, 0.8),
  deep: mul(C, 0.55),
  glowCol: G.clone(),
  flare: 1,
  moon: 0,
  stars: 0.15,
  grade: new THREE.Color(1.02, 0.99, 0.96),
  exposure: 1,
  // Canvas / Shadows clouds; gold only on the rims facing the low sun
  cDark: mix(C, S, 0.3, 1.0),
  cMid: mix(C, S, 0.55, 0.95),
  cRim: mul(G, 0.42),
  cUnder: mul(G, 0.03),
  cSun: mix(S, G, 0.35, 0.5),
  room: new THREE.Color(1.07, 1.0, 0.88),
  haze: mix(G, O, 0.15, 0.62),
  hazeK: 0.62,
};

export const DAY: Look = {
  day: 1,
  dusk: 0,
  lights: 0,
  glow: 0.45,
  // a clean architectural model under soft daylight: warm cream sun from the upper left, cool sky fill
  sun: mul(O, 1.2),
  amb: mix(O, S, 0.5, 0.55),
  ground: mix(S, O, 0.2, 0.85),
  body: mix(S, O, 0.27),
  fog: mix(O, S, 0.1, 0.92),
  deep: mix(O, S, 0.55, 0.72),
  glowCol: mix(O, G, 0.3),
  flare: 0.5,
  moon: 0,
  stars: 0,
  grade: new THREE.Color(1, 1, 1),
  exposure: 1,
  cDark: mix(S, O, 0.4, 0.85),
  cMid: mul(O, 0.62),
  cRim: mul(O, 0.32),
  cUnder: mul(S, 0.1),
  cSun: mul(O, 0.5),
  room: new THREE.Color(1.05, 1.04, 1.0),
  haze: mix(O, G, 0.25, 0.9),
  hazeK: 0.28,
};

const COLOR_KEYS = ["sun", "amb", "ground", "body", "fog", "deep", "glowCol", "grade", "cDark", "cMid", "cRim", "cUnder", "cSun", "room", "haze"] as const;
const NUM_KEYS = ["day", "dusk", "lights", "glow", "flare", "moon", "stars", "exposure", "hazeK"] as const;

export const makeLook = (): Look => {
  const l = {} as Look;
  for (const k of COLOR_KEYS) l[k] = new THREE.Color();
  for (const k of NUM_KEYS) l[k] = 0;
  return l;
};

export function lerpLook(a: Look, b: Look, t: number, out: Look): Look {
  for (const k of COLOR_KEYS) out[k].copy(a[k]).lerp(b[k], t);
  for (const k of NUM_KEYS) out[k] = a[k] + (b[k] - a[k]) * t;
  return out;
}

const ss = (x: number) => x * x * (3 - 2 * x);

/** hour (0..24) -> the blended look: night .. dawn 5-6.5 .. day 8.5-16.5 .. dusk 18.5 .. night 20 */
const SEG: [number, number, Look, Look][] = [
  [0, 5, NIGHT, NIGHT],
  [5, 6.5, NIGHT, DUSK],
  [6.5, 8.5, DUSK, DAY],
  [8.5, 16.5, DAY, DAY],
  [16.5, 18.5, DAY, DUSK],
  [18.5, 20, DUSK, NIGHT],
  [20, 24, NIGHT, NIGHT],
];
export function lookAt(hour: number, out: Look): Look {
  const h = ((hour % 24) + 24) % 24;
  for (const [a, b, la, lb] of SEG) {
    if (h >= a && h <= b) return lerpLook(la, lb, ss((h - a) / (b - a)), out);
  }
  return lerpLook(NIGHT, NIGHT, 0, out);
}

/** preset hours: the HUD's DAY / DUSK / NIGHT */
export const PRESET_HOUR = { day: 13, dusk: 18.5, night: 23 } as const;

const D2R = Math.PI / 180;
/** sun azimuth (deg; 0 = north = screen up at heading 0, negative = west = screen left): rises upper right, sets upper left */
function sunAz(h: number) {
  if (h <= 13) return 72 + ((Math.max(5, h) - 5) / 8) * (-51 - 72);
  return -51 + ((Math.min(20.5, h) - 13) / 7.5) * (-84 + 51);
}
/** sun elevation (deg): 47 deg at 13:00 (the brief's upper-left light), ~11 deg at the dusk preset, below 0 at night */
export function sunElevation(h: number) {
  const hh = ((h % 24) + 24) % 24;
  return 47 * Math.sin((Math.PI * (hh - 5.6)) / 14);
}
/** world direction TO the light (sun by day, moon by night; both from the upper left at night) */
export function lightDir(hour: number, out: THREE.Vector3): THREE.Vector3 {
  const h = ((hour % 24) + 24) % 24;
  const el = Math.max(6, sunElevation(h));
  const az = sunAz(h);
  const ce = Math.cos(el * D2R);
  return out.set(Math.sin(az * D2R) * ce, Math.sin(el * D2R), -Math.cos(az * D2R) * ce).normalize();
}
export function sunAzimuth(hour: number) {
  return sunAz(((hour % 24) + 24) % 24);
}

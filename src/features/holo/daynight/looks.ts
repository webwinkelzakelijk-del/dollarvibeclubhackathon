/**
 * D-1 — the two looks + the clock.
 *   NIGHT = today's neon city (every value reproduces the original look).
 *   DAY   = an architect's white maquette on a cream base; ONLY the brands carry colour.
 * Time of day is told ONLY by the sun's shadow (direction + length) and the light colour (warm low sun, neutral
 * noon); there is no sun object. Dusk / dawn are the terminator sweep (night share p 0..1 of the hour).
 * Brief palette only (Canvas, Outline, Signs, Active, Shadows + derived tints). Colours are linear.
 */
import * as THREE from "three";
import { CITY_HEX } from "../map/palette";

const hex = (h: number) => new THREE.Color(h);
const O = hex(CITY_HEX.outline);
const S = hex(CITY_HEX.shadows);
const G = hex(CITY_HEX.signs);
const C = hex(CITY_HEX.canvas);
const V = hex(CITY_HEX.void);
const W = new THREE.Color(1, 1, 1);
const mix = (a: THREE.Color, b: THREE.Color, t: number, k = 1) => a.clone().lerp(b, t).multiplyScalar(k);
const mul = (a: THREE.Color, k: number) => a.clone().multiplyScalar(k);

/** the maquette's materials */
export const DAY_MAT = {
  /** cream base (Outline) */
  ground: mul(O, 1.0),
  /** white-cream card buildings (Outline lightened) */
  body: mix(O, W, 0.45),
  /** paper haze around the floating model (= fog / sky at the slab's horizon) */
  fog: mix(O, S, 0.14, 0.93),
  /** the void under the slab by day */
  deep: mix(O, S, 0.4, 0.78),
  /** C-3 room light tint */
  room: new THREE.Color(1.06, 1.04, 0.98),
  /** C-8 clouds: white paper */
  cDark: mix(O, S, 0.3, 0.9),
  cMid: mul(O, 0.92),
  cRim: mul(O, 0.5),
  cUnder: mul(S, 0.12),
  cSun: mul(O, 0.6),
};

/** NIGHT: the original values (map defaults + C-8 night clouds) */
export const NIGHT_MAT = {
  fog: V.clone(),
  deep: mul(V, 0.55),
  room: new THREE.Color(1, 1, 1),
  cDark: mul(C, 1.15),
  cMid: mul(S, 1.05),
  cRim: mul(O, 0.2),
  cUnder: mul(hex(CITY_HEX.active), 0.05),
  cSun: mul(S, 0.5).add(mul(O, 0.035)),
};

/** sun + sky light by sun elevation: warm Signs-gold low sun, neutral cream noon; a cool Shadows-tinted fill */
const SUN_NOON = mul(O, 0.5);
const SUN_LOW = mix(O, G, 0.62, 0.5);
const AMB_NOON = mix(O, S, 0.2, 0.6);
const AMB_LOW = mix(O, S, 0.36, 0.56);
export function dayLight(hour: number, sun: THREE.Color, amb: THREE.Color): number {
  const el = sunElevation(hour);
  const warm = 1 - THREE.MathUtils.smoothstep(el, 8, 36);
  sun.copy(SUN_NOON).lerp(SUN_LOW, warm);
  amb.copy(AMB_NOON).lerp(AMB_LOW, warm);
  return warm;
}

/** preset hours: DAY = mid-afternoon (long soft shadows from the upper left), NIGHT = late evening */
export const PRESET_HOUR = { day: 15.5, dusk: 19.25, night: 23 } as const;
/** the sweeps: dusk 18:45 -> 19:45 the neon takes over; dawn 06:00 -> 07:00 the reverse */
const DUSK0 = 18.75;
const DUSK1 = 19.75;
const DAWN0 = 6;
const DAWN1 = 7;
/** night share 0 (all maquette) .. 1 (all neon) at an hour */
export function nightAt(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  if (h >= DAWN1 && h <= DUSK0) return 0;
  if (h >= DUSK1 || h <= DAWN0) return 1;
  if (h < DAWN1) return 1 - (h - DAWN0) / (DAWN1 - DAWN0);
  return (h - DUSK0) / (DUSK1 - DUSK0);
}

const D2R = Math.PI / 180;
/** sun azimuth (deg; 0 = north = screen up at heading 0, negative = west = screen left): rises upper right, sets upper left */
function sunAz(h: number) {
  if (h <= 13) return 72 + ((Math.max(5, h) - 5) / 8) * (-51 - 72);
  return -51 + ((Math.min(20.5, h) - 13) / 7.5) * (-84 + 51);
}
/** sun elevation (deg): 47 at 13:00, ~34 at the DAY preset, low and long around the sweeps */
export function sunElevation(h: number) {
  const hh = ((h % 24) + 24) % 24;
  return 47 * Math.sin((Math.PI * (hh - 5.6)) / 14);
}
/** world direction TO the sun; the elevation is kept >= 11 deg so the shadows stay long but never infinite */
export function lightDir(hour: number, out: THREE.Vector3): THREE.Vector3 {
  const h = ((hour % 24) + 24) % 24;
  const el = Math.max(11, Math.min(60, sunElevation(h)));
  const az = sunAz(h);
  const ce = Math.cos(el * D2R);
  return out.set(Math.sin(az * D2R) * ce, Math.sin(el * D2R), -Math.cos(az * D2R) * ce).normalize();
}

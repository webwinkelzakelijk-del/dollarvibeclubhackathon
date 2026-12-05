/**
 * Day/night model: everything derives from the viewer's local hour (0..24, fractional).
 * Keyframes are interpolated so scrubbing is smooth.
 */
export type Phase = "night" | "dawn" | "day" | "dusk";

export type Sky = {
  hour: number;
  phase: Phase;
  /** Multiply tint (rgb) and its strength. */
  tint: [number, number, number];
  tintA: number;
  /** Soft-light haze colour + strength (warm by day, pink at dawn, amber at dusk). */
  haze: [number, number, number];
  hazeA: number;
  stars: number;
  /** Warm window / lamp glow 0..1. */
  glow: number;
};

type K = { h: number; tint: [number, number, number]; tintA: number; haze: [number, number, number]; hazeA: number; stars: number; glow: number };

const NIGHT: Omit<K, "h"> = { tint: [24, 36, 92], tintA: 0.42, haze: [60, 80, 170], hazeA: 0.1, stars: 1, glow: 1 };
const KEYS: K[] = [
  { h: 0, ...NIGHT },
  { h: 4.8, ...NIGHT },
  { h: 6.2, tint: [120, 80, 120], tintA: 0.22, haze: [255, 150, 140], hazeA: 0.16, stars: 0.25, glow: 0.55 },
  { h: 7.6, tint: [255, 240, 220], tintA: 0.0, haze: [255, 214, 160], hazeA: 0.025, stars: 0, glow: 0 },
  { h: 16.8, tint: [255, 240, 220], tintA: 0.0, haze: [255, 214, 160], hazeA: 0.025, stars: 0, glow: 0 },
  { h: 18.4, tint: [150, 70, 90], tintA: 0.2, haze: [255, 140, 70], hazeA: 0.18, stars: 0.15, glow: 0.75 },
  { h: 20.2, ...NIGHT },
  { h: 24, ...NIGHT },
];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export function phaseOf(h: number): Phase {
  if (h >= 4.8 && h < 7.2) return "dawn";
  if (h >= 7.2 && h < 17.2) return "day";
  if (h >= 17.2 && h < 20.2) return "dusk";
  return "night";
}

export function skyAt(hour: number): Sky {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].h <= h) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  const t = b.h === a.h ? 0 : (h - a.h) / (b.h - a.h);
  const s = t * t * (3 - 2 * t);
  return {
    hour: h,
    phase: phaseOf(h),
    tint: lerp3(a.tint, b.tint, s),
    tintA: lerp(a.tintA, b.tintA, s),
    haze: lerp3(a.haze, b.haze, s),
    hazeA: lerp(a.hazeA, b.hazeA, s),
    stars: lerp(a.stars, b.stars, s),
    glow: lerp(a.glow, b.glow, s),
  };
}

export function localHour(d = new Date()): number {
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
}

export function fmtHour(h: number): string {
  const hh = Math.floor(h) % 24;
  const mm = Math.floor((h - Math.floor(h)) * 60);
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export const rgb = (c: [number, number, number], a = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;

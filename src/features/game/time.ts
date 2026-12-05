/**
 * Day/night. The HOST owns the daylight value (`useWorld().daylight`, 0 = night, 1 = day) and tints
 * the world; this lane only derives accents from it (stars, moon, lamp + window glow) and offers a
 * time-of-day control that calls `setDaylightOverride`. Without a host value we compute it locally.
 */
export type Phase = "night" | "dawn" | "day" | "dusk";

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Local-clock daylight curve: night until 05:00, sunrise to 07:30, day, sunset 17:00 to 20:15. */
export function daylightAt(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  if (h < 5 || h >= 20.25) return 0;
  if (h < 7.5) return smooth((h - 5) / 2.5);
  if (h < 17) return 1;
  return smooth(1 - (h - 17) / 3.25);
}

export function phaseOf(h: number): Phase {
  if (h >= 5 && h < 7.5) return "dawn";
  if (h >= 7.5 && h < 17) return "day";
  if (h >= 17 && h < 20.25) return "dusk";
  return "night";
}

/** Derived accents from daylight. */
export function accents(daylight: number) {
  const d = clamp01(daylight);
  return {
    /** warm window / lamp glow */
    glow: clamp01((0.85 - d) / 0.7),
    stars: clamp01((0.45 - d) / 0.45),
    night: d < 0.5,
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

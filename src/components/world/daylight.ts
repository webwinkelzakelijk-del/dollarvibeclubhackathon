/**
 * Day/night for the business district (host-owned). 0 = full night (concept 17), 1 = full day (concept 16).
 * Viewer's local clock: night 20:00–06:00, dawn 06:00–08:00, day 08:00–18:00, dusk 18:00–20:00.
 */
const smooth = (t: number) => t * t * (3 - 2 * t);

export function daylightAt(date: Date): number {
  const h = date.getHours() + date.getMinutes() / 60;
  if (h >= 8 && h < 18) return 1;
  if (h >= 20 || h < 6) return 0;
  if (h >= 6 && h < 8) return Math.round(smooth((h - 6) / 2) * 1000) / 1000;
  return Math.round(smooth(1 - (h - 18) / 2) * 1000) / 1000;
}

/** `?time=day|night|dusk` or `?daylight=0..1` for demos and screenshots. */
export function daylightFromUrl(search: string): number | null {
  const q = new URLSearchParams(search);
  const t = q.get("time");
  if (t === "day") return 1;
  if (t === "night") return 0;
  if (t === "dusk" || t === "dawn") return 0.5;
  const d = q.get("daylight");
  if (d != null && d !== "" && !Number.isNaN(Number(d))) return Math.min(1, Math.max(0, Number(d)));
  return null;
}

/** Brand colour with gold fallback. */
export const brandOf = (p: { brand?: { primary?: string } }) => p.brand?.primary ?? "#F2C06B";

/** Lane H time helpers (tiny, first-paint safe). Pure; callers pass their own clock. */
import type { LiveRoom } from "@/lib/rooms";

/* ---------------------------------- new arrivals ----------------------------- */

const DAY = 86_400_000;

/** A member's room placed in the last 7 days. Seed (demo) rooms are never "new". Pure, uses the caller's clock. */
export function isNewArrival(r: Pick<LiveRoom, "placedAt" | "isSeed">, now = Date.now()): boolean {
  if (!r.placedAt || r.isSeed) return false;
  const t = Date.parse(r.placedAt);
  if (!Number.isFinite(t)) return false;
  return now - t < 7 * DAY && now - t > -DAY;
}

/** The (at most) 3 most recent new arrivals that get a map marker; memoised per rooms array + minute. */
let memo: { rooms: unknown; now: number; set: Set<string> } | null = null;
export function newestArrivals(rooms: LiveRoom[], now: number, max = 3): Set<string> {
  if (memo && memo.rooms === rooms && memo.now === now) return memo.set;
  const set = new Set(
    rooms
      .filter((r) => isNewArrival(r, now))
      .sort((a, b) => Date.parse(b.placedAt ?? "") - Date.parse(a.placedAt ?? ""))
      .slice(0, max)
      .map((r) => r.slug),
  );
  memo = { rooms, now, set };
  return set;
}

export function ago(iso: string | null, now = Date.now()): string {
  if (!iso) return "";
  const d = Math.max(0, now - Date.parse(iso));
  if (d < 60_000) return "just now";
  if (d < 3_600_000) return `${Math.round(d / 60_000)} min ago`;
  if (d < DAY) return `${Math.round(d / 3_600_000)} h ago`;
  const days = Math.round(d / DAY);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

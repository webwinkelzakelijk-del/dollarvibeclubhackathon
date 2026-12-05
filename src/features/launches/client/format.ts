/** Time formatting for Lane G (client). */

export type Parts = { d: number; h: number; m: number; s: number; total: number };

export function parts(ms: number): Parts {
  const total = Math.max(0, ms);
  const sec = Math.floor(total / 1000);
  return { d: Math.floor(sec / 86400), h: Math.floor((sec % 86400) / 3600), m: Math.floor((sec % 3600) / 60), s: sec % 60, total };
}

const p2 = (n: number) => String(n).padStart(2, "0");

/** dd:hh:mm style countdown; mm:ss within the last 10 minutes. */
export function countdown(ms: number): string {
  const t = parts(ms);
  if (ms <= 10 * 60_000) return `${p2(t.m)}:${p2(t.s)}`;
  if (t.d > 0) return `${t.d}d ${p2(t.h)}h ${p2(t.m)}m`;
  return `${p2(t.h)}h ${p2(t.m)}m`;
}

/** Short human duration, e.g. "1h 20m", "3d". */
export function shortDuration(ms: number): string {
  const t = parts(ms);
  if (t.d > 0) return t.h ? `${t.d}d ${t.h}h` : `${t.d}d`;
  if (t.h > 0) return t.m ? `${t.h}h ${t.m}m` : `${t.h}h`;
  if (t.m > 0) return `${t.m}m`;
  return `${t.s}s`;
}

export function timeAgo(iso: string, now: number): string {
  const diff = now - Date.parse(iso);
  if (diff < 45_000) return "just now";
  if (diff < 3600_000) return `${Math.round(diff / 60_000)}m ago`;
  if (diff < 86400_000) return `${Math.round(diff / 3600_000)}h ago`;
  if (diff < 7 * 86400_000) return `${Math.round(diff / 86400_000)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** "Sat 5 Dec, 20:00 CET" in the viewer's timezone. */
export function localWhen(iso: string, opts?: { withZone?: boolean }): string {
  const d = new Date(iso);
  try {
    return d.toLocaleString(undefined, {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      ...(opts?.withZone !== false ? { timeZoneName: "short" } : {}),
    });
  } catch {
    return d.toString();
  }
}

export function localTimeOnly(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

export function viewerZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return "local time";
  }
}

/** Relative day label: "Today", "Tomorrow", or weekday/date. */
export function dayLabel(iso: string, now: number): string {
  const d = new Date(iso);
  const n = new Date(now);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(d) - startOf(n)) / 864e5);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days > 1 && days < 7) return d.toLocaleDateString(undefined, { weekday: "long" });
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

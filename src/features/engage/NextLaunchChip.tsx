"use client";
import { useCallback, useEffect, useState } from "react";
import type { WorldEvent } from "@/lib/events";
import "./engage.css";

/**
 * C-9 — "come back for a launch" (brief p.4): ONE chip on the map for the next launch in the district.
 * Upcoming within 7 days -> "NEXT LAUNCH · title · 2d 4h" ; running -> "LIVE NOW". Click = that room's profile on
 * its Launch tab. Hidden when nothing is scheduled. One 1 s timer while shown; refetches on launch.* world events.
 */
type L = { id: string; roomSlug: string; roomName: string; title: string; startsAt: string; durationMinutes: number; cancelled: boolean };

const WINDOW_MS = 7 * 24 * 3600_000;

function pick(list: L[], now: number): L | null {
  let best: L | null = null;
  for (const l of list) {
    if (l.cancelled) continue;
    const s = Date.parse(l.startsAt);
    const e = s + (l.durationMinutes || 60) * 60_000;
    if (e < now || s - now > WINDOW_MS) continue;
    if (!best || s < Date.parse(best.startsAt)) best = l;
  }
  return best;
}

function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m}m ${String(s % 60).padStart(2, "0")}s`;
}

export function NextLaunchChip({
  onOpen,
  subscribe,
  className,
}: {
  /** open the room's profile on a tab (the host's openProfile) */
  onOpen: (slug: string, tab: string) => void;
  /** the host's world-event fan-out (refetch when launches change) */
  subscribe?: (cb: (e: WorldEvent) => void) => () => void;
  className?: string;
}) {
  const [list, setList] = useState<L[] | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const load = useCallback(() => {
    fetch("/api/launches", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && Array.isArray(d.launches) && setList(d.launches))
      .catch(() => {});
  }, []);
  useEffect(() => {
    // after the first frames: the map has priority
    const t = window.setTimeout(load, 1200);
    return () => window.clearTimeout(t);
  }, [load]);
  useEffect(() => {
    if (!subscribe) return;
    return subscribe((e) => {
      if (typeof e.type === "string" && e.type.startsWith("launch.")) load();
    });
  }, [subscribe, load]);
  const next = list ? pick(list, now) : null;
  useEffect(() => {
    if (!next) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [next]);
  if (!next) return null;
  const start = Date.parse(next.startsAt);
  const live = now >= start;
  const label = `${live ? "Live now" : "Next launch"}: ${next.title} at ${next.roomName}${live ? "" : `, starts in ${countdown(start - now)}`}. Open the launch.`;
  return (
    <button
      type="button"
      className={`c9-launch-chip${live ? " is-live" : ""}${className ? ` ${className}` : ""}`}
      onClick={() => onOpen(next.roomSlug, "launch")}
      aria-label={label}
      title={next.title}
      data-testid="next-launch-chip"
    >
      <span className="c9-dot" aria-hidden />
      <span className="c9-k" aria-hidden>
        {live ? "Live now" : "Next launch"}
      </span>
      <span className="c9-t" aria-hidden>
        {next.roomName} · {next.title}
      </span>
      {!live && (
        <span className="c9-n" aria-hidden>
          {countdown(start - now)}
        </span>
      )}
    </button>
  );
}

"use client";
import { useContext, useMemo } from "react";
import { WorldContext } from "@/extensions/world-context";
import type { LiveRoom } from "@/lib/rooms";
import "./engage.css";

/**
 * C-9 — "explore one more room" (brief p.4): the foot of every profile shows the 3 nearest neighbours on the grid
 * and a Surprise me button. Click = fly to that building and open its profile. Needs the host's WorldContext
 * (holo, flat and classic all provide it); renders nothing without it.
 */
function nearest(rooms: LiveRoom[], me: LiveRoom, n: number): LiveRoom[] {
  return rooms
    .filter((r) => r.slug !== me.slug)
    .map((r) => ({ r, d: Math.hypot(r.x - me.x, r.y - me.y) + (r.isDemo ? 0.01 : 0) }))
    .sort((a, b) => a.d - b.d || a.r.slug.localeCompare(b.r.slug))
    .slice(0, n)
    .map((x) => x.r);
}

export function NextDoor({ room }: { room: LiveRoom }) {
  const world = useContext(WorldContext);
  const rooms = world?.rooms;
  const near = useMemo(() => (rooms ? nearest(rooms, room, 3) : []), [rooms, room]);
  if (!world || !rooms || near.length === 0) return null;
  const go = (r: LiveRoom) => {
    world.camera.focusCell(r.x, r.y, { animate: true });
    world.openProfile(r.slug);
  };
  const surprise = () => {
    const skip = new Set([room.slug, ...near.map((r) => r.slug)]);
    const pool = rooms.filter((r) => !skip.has(r.slug));
    const list = pool.length ? pool : rooms.filter((r) => r.slug !== room.slug);
    if (list.length) go(list[Math.floor(Math.random() * list.length)]);
  };
  return (
    <nav className="c9-nextdoor" aria-label={`Next door to ${room.profile.name}`} data-testid="next-door">
      <p className="c9-nd-label">Next door</p>
      <ul>
        {near.map((r) => (
          <li key={r.slug}>
            <button type="button" onClick={() => go(r)} style={{ ["--c9-brand" as string]: r.profile.brand?.primary ?? "#72c6bd" }}>
              <span className="c9-nd-dot" aria-hidden />
              <span className="c9-nd-name">{r.profile.name}</span>
              <span className="c9-nd-cat">
                {r.profile.category}
                {r.isDemo ? " · Demo" : ""}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="c9-nd-surprise" onClick={surprise}>
        Surprise me <span aria-hidden>↗</span>
      </button>
    </nav>
  );
}

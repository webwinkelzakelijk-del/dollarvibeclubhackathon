"use client";
import type { CSSProperties } from "react";
import { useWorld } from "@/extensions/world-context";
import type { RoomProps } from "@/extensions/types";
import { cellTop, roomArtBox, roomCanvasToWorld } from "@/lib/iso";
import { mainframeSpot } from "./spot";
import { alpha, brandColor } from "./looks";
import { useDaylight, useGame, useHydrated } from "./store";
import { accents } from "./time";

/**
 * Per room (EAGER, so kept tiny: no CSS module, no timers, no animation, no backdrop-filter).
 * Drawn by the host inside a box that sits exactly on the room's art box, so coordinates are LOCAL
 * to roomArtBox. Renders nothing by day for rooms you haven't visited.
 *  - after dusk: warm interior light + a brand-coloured glow around the screen
 *  - a quiet "visited" mark
 *  - a gold floor ring while you stand at the screen
 */
const abs: CSSProperties = { position: "absolute", pointerEvents: "none" };

export function TileOverlay({ room }: RoomProps) {
  const world = useWorld();
  const { glow } = accents(useDaylight(world.daylight));
  const visited = useGame((u) => !!u.stamps[room.slug]);
  const ring = useGame((u) => u.prompt?.kind === "profile" && u.prompt.slug === room.slug);
  const hydrated = useHydrated();
  if (!hydrated || (glow <= 0.02 && !visited && !ring)) return null;

  const box = roomArtBox(room.x, room.y);
  const local = (p: { x: number; y: number }) => ({ x: p.x - box.left, y: p.y - box.top });
  const brand = brandColor(room);
  let screen: { x: number; y: number } | null = null;
  if (glow > 0.02) {
    const mf = room.mainframe;
    screen = local(roomCanvasToWorld(room.x, room.y, mf.x + mf.w / 2, mf.y + mf.h / 2));
  }
  const spot = ring ? local(cellTop(mainframeSpot(room).x, mainframeSpot(room).y)) : null;
  const front = visited ? local(cellTop(room.x + 1, room.y + 1)) : null;
  return (
    <>
      {screen ? (
        <>
          <div
            style={{
              ...abs,
              left: box.width * 0.16,
              top: box.height * 0.34,
              width: box.width * 0.68,
              height: box.height * 0.46,
              borderRadius: "50%",
              opacity: glow * 0.4,
              background: "radial-gradient(closest-side, rgba(255,205,140,0.5), rgba(242,192,107,0.14) 60%, rgba(242,192,107,0) 100%)",
            }}
          />
          <div
            style={{
              ...abs,
              left: screen.x - 44,
              top: screen.y - 38,
              width: 88,
              height: 76,
              borderRadius: "50%",
              opacity: glow * 0.7,
              background: `radial-gradient(closest-side, ${alpha(brand, 0.7)}, ${alpha(brand, 0.18)} 55%, ${alpha(brand, 0)} 100%)`,
            }}
          />
        </>
      ) : null}
      {spot ? (
        <svg style={{ ...abs, left: spot.x - 44, top: spot.y - 20, width: 88, height: 40 }} viewBox="0 0 88 40" aria-hidden>
          <ellipse cx="44" cy="20" rx="40" ry="17" fill={alpha("#F2C06B", 0.1)} stroke="#F2C06B" strokeWidth="1.6" />
        </svg>
      ) : null}
      {front ? (
        <svg style={{ ...abs, left: front.x + 30, top: front.y - 44 }} width="20" height="20" viewBox="0 0 20 20" aria-label="Visited">
          <circle cx="10" cy="10" r="8.5" fill="rgba(16,21,29,0.82)" stroke={brand} strokeWidth="1.3" />
          <path d="M6.2 10.3 L8.8 12.8 L13.8 7.4" fill="none" stroke="#F4F1E9" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : null}
    </>
  );
}

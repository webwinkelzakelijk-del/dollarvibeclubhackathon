"use client";
import { useWorld } from "@/extensions/world-context";
import type { RoomProps } from "@/extensions/types";
import { cellTop, roomArtBox, roomCanvasToWorld } from "@/lib/iso";
import { mainframeSpot } from "./grid";
import { alpha, brandColor } from "./looks";
import { useDaylight, useGame, useHydrated } from "./store";
import { accents } from "./time";
import s from "./game.module.css";

/**
 * Per room, drawn by the host inside a box that sits exactly on the room's art box (so coordinates
 * here are LOCAL to roomArtBox): warm interior light + a brand-coloured screen glow after dusk,
 * a quiet "visited" mark, and a gold floor ring when you stand at the screen.
 */
export function TileOverlay({ room }: RoomProps) {
  const world = useWorld();
  const { glow } = accents(useDaylight(world.daylight));
  const visited = useGame((u) => !!u.stamps[room.slug]);
  const ring = useGame((u) => u.prompt?.kind === "profile" && u.prompt.slug === room.slug);
  const hydrated = useHydrated();
  const box = roomArtBox(room.x, room.y);
  const local = (p: { x: number; y: number }) => ({ x: p.x - box.left, y: p.y - box.top });
  const mf = room.mainframe;
  const scr = local(roomCanvasToWorld(room.x, room.y, mf.x + mf.w / 2, mf.y + mf.h / 2));
  const spotC = mainframeSpot(room);
  const spot = local(cellTop(spotC.x, spotC.y));
  const front = local(cellTop(room.x + 1, room.y + 1));
  const brand = brandColor(room);
  if (!hydrated) return null;
  return (
    <>
      {glow > 0.02 ? (
        <>
          <div
            className={`${s.glow} ${s.glowPulse}`}
            style={{
              left: box.width * 0.16,
              top: box.height * 0.34,
              width: box.width * 0.68,
              height: box.height * 0.46,
              opacity: glow * 0.5,
              background: "radial-gradient(closest-side, rgba(255,205,140,0.5), rgba(242,192,107,0.14) 60%, rgba(242,192,107,0) 100%)",
            }}
          />
          <div
            className={s.glow}
            style={{
              left: scr.x - 44,
              top: scr.y - 38,
              width: 88,
              height: 76,
              opacity: glow * 0.85,
              background: `radial-gradient(closest-side, ${alpha(brand, 0.7)}, ${alpha(brand, 0.18)} 55%, ${alpha(brand, 0)} 100%)`,
            }}
          />
        </>
      ) : null}
      {ring ? (
        <svg className={s.seal} style={{ left: spot.x - 44, top: spot.y - 20, width: 88, height: 40 }} viewBox="0 0 88 40" aria-hidden>
          <ellipse className={s.glowPulse} cx="44" cy="20" rx="40" ry="17" fill={alpha("#F2C06B", 0.1)} stroke="#F2C06B" strokeWidth="1.6" />
        </svg>
      ) : null}
      {visited ? (
        <svg className={s.seal} style={{ left: front.x + 30, top: front.y - 44 }} width="20" height="20" viewBox="0 0 20 20" aria-label="Visited">
          <circle cx="10" cy="10" r="8.5" fill="rgba(16,21,29,0.82)" stroke={brand} strokeWidth="1.3" />
          <path d="M6.2 10.3 L8.8 12.8 L13.8 7.4" fill="none" stroke="#F4F1E9" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : null}
    </>
  );
}

"use client";
import type { RoomProps } from "@/extensions/types";
import { cellTop, roomArtBox, roomCanvasToWorld } from "@/lib/iso";
import { mainframeSpot } from "./grid";
import { roomColor } from "./looks";
import { useGame } from "./store";
import { skyAt } from "./time";
import s from "./game.module.css";

/** Per room: warm window/screen glow at night, a passport seal once stamped, a "meet the owner" ring. */
export function TileOverlay({ room }: RoomProps) {
  const hour = useGame((u) => u.hourOverride ?? u.liveHour);
  const stamped = useGame((u) => !!u.stamps[room.slug]);
  const ring = useGame((u) => u.prompt?.kind === "profile" && u.prompt.slug === room.slug);
  const glow = skyAt(hour).glow;
  const mf = room.mainframe;
  const scr = roomCanvasToWorld(room.x, room.y, mf.x + mf.w / 2, mf.y + mf.h / 2);
  const box = roomArtBox(room.x, room.y);
  const bottom = cellTop(room.x + 1, room.y + 1);
  const spot = cellTop(mainframeSpot(room).x, mainframeSpot(room).y);
  const z = room.x + room.y;
  return (
    <>
      {glow > 0.02 ? (
        <>
          {/* room interior warmth */}
          <div
            className={`${s.glow} ${s.glowPulse}`}
            style={{
              left: box.left + box.width * 0.18,
              top: box.top + box.height * 0.3,
              width: box.width * 0.64,
              height: box.height * 0.5,
              opacity: glow * 0.55,
              background: "radial-gradient(closest-side, rgba(255,196,110,0.55), rgba(242,192,107,0.18) 60%, rgba(242,192,107,0) 100%)",
              zIndex: z,
            }}
          />
          {/* screen glow around the mainframe */}
          <div
            className={s.glow}
            style={{
              left: scr.x - 46,
              top: scr.y - 40,
              width: 92,
              height: 80,
              opacity: glow * 0.9,
              background: "radial-gradient(closest-side, rgba(114,198,189,0.75), rgba(114,198,189,0.2) 55%, rgba(114,198,189,0) 100%)",
              zIndex: z,
            }}
          />
        </>
      ) : null}
      {ring ? (
        <svg className={s.glow} style={{ left: spot.x - 60, top: spot.y - 30, width: 120, height: 60, mixBlendMode: "normal", zIndex: z }} viewBox="0 0 120 60" aria-hidden>
          <ellipse cx="60" cy="30" rx="54" ry="25" fill="rgba(242,192,107,0.12)" stroke="#F2C06B" strokeWidth="3.5" className={s.glowPulse} />
          <ellipse cx="60" cy="30" rx="42" ry="19" fill="none" stroke="#FFE2A8" strokeWidth="1.5" strokeDasharray="5 5" />
        </svg>
      ) : null}
      {stamped ? (
        <svg className={s.seal} style={{ left: bottom.x + 34, top: bottom.y - 58, zIndex: z }} width="34" height="34" viewBox="0 0 34 34" aria-label="Stamped in your passport">
          <circle cx="17" cy="17" r="14.5" fill="#10151D" stroke={roomColor(room.slug)} strokeWidth="2.4" strokeDasharray="2 2.2" />
          <path d="M10.5 17.5 L15 22 L24 12.5" fill="none" stroke={roomColor(room.slug)} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : null}
    </>
  );
}

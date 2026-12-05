"use client";
import { useWorld } from "@/extensions/world-context";
import type { RoomProps } from "@/extensions/types";
import { availabilityShort, type AvailabilityStatus } from "../types";
import { requestAutoplay } from "./store";
import "./showcase-map.css";

/**
 * The "open for work" sign on the room's doorstep (front corner of the plot), plus an optional
 * speaker when the owner recorded an audio intro. Constant screen size: scale(var(--iz)) from the host.
 * The host wraps TileOverlays in the room's 256x256 art box; the floor's front corner is (128, 256).
 */
export default function Pill({ room, status, until, audio, quality }: RoomProps & { status: AvailabilityStatus | null; until: string | null; audio: boolean; quality: "low" | "medium" | "high" }) {
  const world = useWorld();
  const name = room.profile.name;
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const label = status ? availabilityShort(status, until) : null;
  return (
    <div className="vts-pin" data-q={quality} style={{ ["--vts-brand" as string]: room.profile.brand?.primary ?? "#F2C06B" }}>
      <div className="vts-pin-inner">
        {status && (
          <button
            type="button"
            className={`vts-pill is-${status}`}
            onPointerDown={stop}
            onClick={(e) => {
              stop(e);
              world.openProfile(room.slug, "work");
            }}
            aria-label={`${name}: ${label}. Open their work.`}
            title={`${name} · ${label}`}
          >
            <i className="vts-dot" aria-hidden />
            <span>{label}</span>
          </button>
        )}
        {audio && (
          <button
            type="button"
            className="vts-speaker"
            onPointerDown={stop}
            onClick={(e) => {
              stop(e);
              requestAutoplay(room.slug);
              world.openProfile(room.slug, "work");
            }}
            aria-label={`Hear from ${room.profile.ownerName || name}`}
            title={`Hear from ${room.profile.ownerName || name}`}
          >
            <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden>
              <path d="M3.5 7.5h3l4-3.2v11.4l-4-3.2h-3z" fill="currentColor" />
              <path className="vts-wave" d="M13.2 7.2a4 4 0 0 1 0 5.6M15.4 5.2a7 7 0 0 1 0 9.6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}

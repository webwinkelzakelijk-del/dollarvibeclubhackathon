"use client";
import { useEffect, useRef } from "react";
import { useWorld } from "@/extensions/world-context";
import type { RoomProps } from "@/extensions/types";
import { TILE_W } from "@/lib/iso";
import { activeLaunchFor, useLaunchEvents, useNow, useWorldLaunches } from "./store";
import { countdown, shortDuration } from "./format";
import { brandOf, onColor } from "./brand";

/** Keeps the sign readable at any zoom: counter-scales against the camera (clamped). */
function useCounterScale(ref: React.RefObject<HTMLDivElement | null>) {
  const world = useWorld();
  const { camera } = world;
  useEffect(() => {
    const apply = (z: number) => {
      const s = Math.min(1.6, Math.max(0.85, Math.pow(Math.max(z, 0.05), -0.5)));
      ref.current?.style.setProperty("--vtl-scale", s.toFixed(3));
    };
    apply(camera.get().zoom);
    return camera.onChange((c) => apply(c.zoom));
  }, [camera, ref]);
}

export function RocketGlyph({ size = 11 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.5 2.5c2.2-.6 3.6-.4 4 0 .4.4.6 1.8 0 4L9 11 5 7l4.5-4.5Z" />
      <path d="M5 7 2.8 6.6 4.6 4.8l3 .2M9 11l.4 2.2 1.8-1.8-.2-3" />
      <path d="M4.6 11.4c-.8.8-1.1 2.1-1.1 2.1s1.3-.3 2.1-1.1" />
    </svg>
  );
}

/** TileOverlay: countdown sign above a room with an upcoming launch; LIVE banner during the launch window. */
export function LaunchTileBadge({ room }: RoomProps) {
  const world = useWorld();
  useLaunchEvents(world);
  const { launches } = useWorldLaunches();
  const coarse = useNow(60_000);
  const launch = activeLaunchFor(launches, room.id, coarse);
  if (!launch) return null;
  return <Badge room={room} launchId={launch.id} />;
}

function Badge({ room, launchId }: RoomProps & { launchId: string }) {
  const world = useWorld();
  const ref = useRef<HTMLDivElement>(null);
  useCounterScale(ref);
  const { launches } = useWorldLaunches();
  const launch = launches.find((l) => l.id === launchId);
  const start = launch ? Date.parse(launch.startsAt) : 0;
  // Re-render per second only when it matters (last 10 min, or live); otherwise per minute.
  const coarseNow = useNow(60_000);
  const fine = start - coarseNow < 11 * 60_000;
  const fineNow = useNow(fine ? 1000 : 60_000);
  const now = fine ? fineNow : coarseNow;
  if (!launch) return null;
  const end = start + launch.durationMinutes * 60_000;
  const live = now >= start && now < end;
  const left = start - now;
  const soon = !live && left <= 60 * 60_000;
  const final = !live && left <= 10 * 60_000;

  // The host wraps each TileOverlay in a box positioned at the room's art box (raised with its tower),
  // so coordinates here are relative to that 256x256 box: centre-top, just above the roof line.
  const anchor = { left: TILE_W / 2, top: 58 };
  const open = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    world.openProfile(room.slug, "launch");
  };
  const name = room.profile.name;
  const brand = brandOf(room);
  const label = live
    ? `${name} is live now: ${launch.title}. Open launch details.`
    : `${name} launches in ${shortDuration(left)}: ${launch.title}. ${launch.rsvpCount} going. Open launch details.`;

  return (
    <div className="vtl-anchor" style={{ ...anchor, "--vtl-brand": brand.primary, "--vtl-on-brand": onColor(brand.primary) } as React.CSSProperties} ref={ref}>
      <div className="vtl-scaler">
        <div className="vtl-bob vtl-motion">
          <button
            type="button"
            className={`vtl-sign vtl-motion ${live ? "vtl-live" : ""} ${soon ? "vtl-soon" : ""} ${final ? "vtl-final" : ""}`}
            onClick={open}
            onPointerDown={(e) => e.stopPropagation()}
            aria-label={label}
            title={launch.title}
          >
            {live ? (
              <>
                <span className="vtl-shine" />
                <span className="vtl-sign-kicker">
                  <span className="vtl-dot" /> Launch event
                </span>
                <span className="vtl-live-word">LIVE</span>
                <span className="vtl-sign-meta">
                  {launch.rsvpCount} attending · until {new Date(end).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
                </span>
              </>
            ) : (
              <>
                <span className="vtl-sign-kicker">
                  <RocketGlyph /> {final ? "Starting in" : "Launch in"}
                </span>
                <span className="vtl-sign-time">{countdown(left)}</span>
                <span className="vtl-sign-meta">
                  {launch.rsvpCount} attending{launch.viewerRsvp ? " · you're in" : ""}
                </span>
              </>
            )}
          </button>
          <span className="vtl-post" />
          <span className="vtl-post-foot" />
        </div>
      </div>
    </div>
  );
}

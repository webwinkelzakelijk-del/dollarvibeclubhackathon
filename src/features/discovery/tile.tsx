"use client";
/**
 * Lane H per-room TileOverlay: a "NEW" tag + light sweep on new arrivals and a brand ring on the active
 * room's matches. First-paint safe: renders nothing for rooms with nothing to show, no timers of its own
 * (one shared minute clock), no backdrop-filter, animations pause via html[data-vtd-paused].
 */
import { useEffect, useRef } from "react";
import { useWorld } from "@/extensions/world-context";
import type { RoomProps } from "@/extensions/types";
import { roomArtBox, TILE_H, TILE_W } from "@/lib/iso";
import type { LiveRoom } from "@/lib/rooms";
import { hoverStore, matchesStore, tourStore, useNow, useStore } from "./store";
import { ago, newestArrivals } from "./time";

export const brandOf = (r: LiveRoom | undefined) => r?.profile.brand?.primary ?? "#F2C06B";

/** The room whose walkways glow: hovered > current tour stop > entered > open profile. */
export function useActiveSlug(): { slug: string | null; why: "hover" | "tour" | "entered" | "profile" | null } {
  const hover = useStore(hoverStore);
  const tour = useStore(tourStore);
  const { enteredSlug, profileSlug } = useWorld();
  const tourSlug = tour.status === "playing" || tour.status === "paused" ? tour.script?.stops[tour.index]?.slug ?? null : null;
  if (hover) return { slug: hover, why: "hover" };
  if (tourSlug) return { slug: tourSlug, why: "tour" };
  if (enteredSlug) return { slug: enteredSlug, why: "entered" };
  if (profileSlug) return { slug: profileSlug, why: "profile" };
  return { slug: null, why: null };
}

/** "NEW" ribbon + floor shimmer on new arrivals; gold floor ring on the active room's matches. */
export function DiscoveryTile({ room }: RoomProps) {
  const { slug } = useActiveSlug();
  const data = useStore(matchesStore);
  const now = useNow();
  const isMatch = Boolean(slug && slug !== room.slug && data?.matches[slug]?.some((m) => m.slug === room.slug));
  const { enteredSlug, rooms } = useWorld();
  const tour = useStore(tourStore);
  const tourSlug = tour.status === "playing" || tour.status === "paused" ? tour.script?.stops[tour.index]?.slug ?? null : null;
  const focus = tourSlug ?? enteredSlug;
  // While one room is in focus (entered / tour stop), only that room keeps its tag.
  const isNew = now !== null && newestArrivals(rooms, now).has(room.slug) && (!focus || focus === room.slug);
  if (!isMatch && !isNew) return null;
  // The host renders TileOverlay inside a box already positioned at roomArtBox (and raised with the tower).
  const box = roomArtBox(room.x, room.y);
  return (
    <div className="vtd vtd-new" style={{ left: 0, top: 0, width: "100%", height: "100%" }} aria-hidden>
      <svg width={box.width} height={box.height} viewBox={`0 0 ${TILE_W} ${TILE_W}`} style={{ overflow: "visible" }}>
        <defs>
          <clipPath id={`vtd-floor-${room.slug}`}>
            <polygon points={floorPts()} />
          </clipPath>
          <linearGradient id={`vtd-sh-${room.slug}`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#FFF4D6" stopOpacity="0" />
            <stop offset=".5" stopColor="#FFF4D6" stopOpacity=".22" />
            <stop offset="1" stopColor="#FFF4D6" stopOpacity="0" />
          </linearGradient>
        </defs>
        {isMatch && <polygon className="vtd-ring vtd-ringglow" points={floorPts(5)} fill="none" stroke={brandOf(room)} strokeWidth={3} strokeLinejoin="round" style={{ filter: `drop-shadow(0 0 6px ${brandOf(room)})` }} />}
        {isNew && (
          <>
            <g clipPath={`url(#vtd-floor-${room.slug})`}>
              <g transform="skewX(-30)">
                <rect className="vtd-shimmer" x={60} y={TILE_W / 2} width={90} height={TILE_H} fill={`url(#vtd-sh-${room.slug})`} />
              </g>
            </g>
          </>
        )}
      </svg>
      {isNew && <NewPill placedAt={room.placedAt} now={now!} />}
    </div>
  );
}

/** Floor diamond in the 256-px art box (room canvas scaled by 0.5), optionally inset. */
function floorPts(inset = 0): string {
  const s = TILE_W / 512;
  const t = [256 * s, 256 * s + inset];
  const r = [512 * s - inset * 2, 384 * s];
  const b = [256 * s, 512 * s - inset];
  const l = [inset * 2, 384 * s];
  return [t, r, b, l].map((p) => p.join(",")).join(" ");
}

/**
 * A small "New" pill at the plinth's front-left edge. It keeps a constant on-screen size: at most three
 * exist, each listens to the camera and counter-scales its own element (no React re-render, no global CSS var).
 */
function NewPill({ placedAt, now }: { placedAt: string | null; now: number }) {
  const { camera } = useWorld();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let last = 0;
    const apply = (z: number) => {
      if (!ref.current || Math.abs(z - last) < 0.005) return;
      last = z;
      ref.current.style.transform = `translate(-50%, -50%) scale(${1 / Math.max(0.2, z)})`;
    };
    apply(camera.get().zoom || 1);
    return camera.onChange((c) => apply(c.zoom || 1));
  }, [camera]);
  return (
    <div ref={ref} className="vtd-newtag" style={{ left: "25%", top: "88%" }}>
      <i />
      NEW<span>{shortAgo(placedAt, now)}</span>
    </div>
  );
}

function shortAgo(iso: string | null, now: number): string {
  const a = ago(iso, now);
  return a === "just now" ? "today" : a.replace(" ago", "").replace("days", "d").replace(" min", "m").replace(" h", "h").replace("yesterday", "1 d");
}


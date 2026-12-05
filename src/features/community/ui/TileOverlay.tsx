"use client";
import { useId } from "react";
import { useWorld } from "@/extensions/world-context";
import type { RoomProps } from "@/extensions/types";
import { useCommunityBridge, useGuestbookCount, useShowers } from "../store";
import { Coin } from "./Coin";

/**
 * Per room (always loaded, so kept tiny): a small guestbook placard when count > 0 and a gentle
 * shower of tips when someone supports the room. Renders NOTHING otherwise. No per-room timers or
 * SSE listeners — both live in the shared store. The host wraps it in a box at roomArtBox(x, y)
 * (256x256; floor diamond centre = 128,192).
 */
export function CommunityTileOverlay({ room }: RoomProps) {
  const world = useWorld();
  useCommunityBridge(world);
  const count = useGuestbookCount(room.slug);
  const showers = useShowers(room.slug);
  const clip = `vtc-clip-${useId().replace(/:/g, "")}`;
  if (count === 0 && showers.length === 0) return null;
  const brand = room.profile.brand?.primary ?? "#F2C06B";
  return (
    <div className="vtc-tile" style={{ ["--brand" as string]: brand }}>
      {count > 0 && (
        <button
          type="button"
          className="vtc-signpost"
          key={count}
          title={`Guestbook · ${count} signature${count === 1 ? "" : "s"}`}
          aria-label={`${room.profile.name} guestbook, ${count} signatures`}
          onPointerDown={(ev) => ev.stopPropagation()}
          onClick={(ev) => {
            ev.stopPropagation();
            world.openProfile(room.slug, "guestbook");
          }}
        >
          <svg viewBox="0 0 64 60" width="64" height="60" aria-hidden="true">
            <path d="M32 33v24" stroke="#F4F1E9" strokeOpacity=".55" strokeWidth="1.5" />
            <ellipse cx="32" cy="57" rx="7" ry="2.2" fill="#10151D" opacity=".5" />
            <rect x="4.5" y="4.5" width="55" height="28" rx="8" fill="#141B25" fillOpacity=".95" stroke="var(--brand)" strokeWidth="1.5" />
            <clipPath id={clip}>
              <rect x="5" y="5" width="54" height="27" rx="7.5" />
            </clipPath>
            <g clipPath={`url(#${clip})`}>
              <rect className="vtc-sweep" x="-30" y="0" width="16" height="40" fill="#F4F1E9" fillOpacity=".16" transform="skewX(-20)" />
            </g>
            <path d="M10 8.5h44" stroke="#F4F1E9" strokeOpacity=".18" strokeWidth="1" strokeLinecap="round" />
            <path d="M13.5 24h2.5l6.8-6.8a1.3 1.3 0 0 0-2.5-2.5L13.5 21.5z" fill="none" stroke="var(--brand)" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            <text x="40" y="23.5" textAnchor="middle" fontSize={count > 99 ? 11 : 14} fontWeight="650" fill="#F4F1E9" fontFamily="var(--font-geist-sans), ui-sans-serif, system-ui">
              {count > 999 ? "999+" : count}
            </text>
          </svg>
        </button>
      )}
      {showers.map((r) => (
        <div className="vtc-rain" key={r.key}>
          <div className="vtc-rain-glow" />
          {r.tips.map((c, i) => (
            <span
              key={i}
              className="vtc-rain-coin"
              style={{ ["--x0" as string]: `${c.x0}px`, ["--x1" as string]: `${c.x1}px`, ["--y1" as string]: `${c.y1}px`, ["--delay" as string]: `${c.delay}s`, ["--dur" as string]: `${c.dur}s` }}
            >
              <Coin size={16} />
            </span>
          ))}
          <div className="vtc-rain-label">
            <b>+{r.amount} tips</b>
            <small>from {r.name}</small>
          </div>
        </div>
      ))}
    </div>
  );
}

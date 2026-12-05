"use client";
import { useEffect, useRef, useState } from "react";
import { useWorld } from "@/extensions/world-context";
import type { RoomProps } from "@/extensions/types";
import { isFresh, reducedMotion } from "../client";
import { applyWorldEvent, useCommunity } from "../store";
import { Coin } from "./Coin";

type Shower = { key: number; amount: number; name: string; tips: { x0: number; x1: number; y1: number; delay: number; dur: number }[] };

/**
 * Per room: a small guestbook placard (count > 0) and a gentle shower of tips when someone supports the room.
 * The host wraps every TileOverlay in a box already positioned at roomArtBox(room.x, room.y)
 * (256x256, follows the tower height). Floor diamond centre in that box = (128, 192).
 */
export function CommunityTileOverlay({ room }: RoomProps) {
  const world = useWorld();
  const { summary } = useCommunity();
  const count = summary?.guestbook[room.slug] ?? 0;
  const brand = room.profile.brand?.primary ?? "#F2C06B";
  const [showers, setShowers] = useState<Shower[]>([]);
  const [pulse, setPulse] = useState(0);
  const prevCount = useRef(count);

  useEffect(() => {
    if (count > prevCount.current) setPulse((b) => b + 1);
    prevCount.current = count;
  }, [count]);

  useEffect(
    () =>
      world.onWorldEvent((e) => {
        applyWorldEvent(e);
        if (e.type !== "community.donation" || e.payload.roomSlug !== room.slug || !isFresh(e)) return;
        const amount = Number(e.payload.amount) || 1;
        const n = reducedMotion() ? 0 : Math.min(18, 5 + Math.round(Math.sqrt(amount) * 2));
        const tips = Array.from({ length: n }, () => {
          const u = Math.random() * 2 - 1;
          const v = (Math.random() * 2 - 1) * (1 - Math.abs(u));
          return { x0: u * 50, x1: u * 80, y1: 192 + v * 36, delay: Math.random() * 1.1, dur: 1.6 + Math.random() * 0.6 };
        });
        const key = e.id || Date.now() + Math.random();
        setShowers((r) => [...r.slice(-2), { key, amount, name: String(e.payload.donorName ?? "A visitor"), tips }]);
        window.setTimeout(() => setShowers((r) => r.filter((x) => x.key !== key)), 3800);
      }),
    [world, room.slug],
  );

  if (count === 0 && showers.length === 0) return null;
  return (
    <div className="vtc-tile" style={{ ["--brand" as string]: brand }}>
      {count > 0 && (
        <button
          type="button"
          className={`vtc-signpost${pulse ? " vtc-pulse" : ""}`}
          key={pulse}
          title={`Guestbook · ${count} signature${count === 1 ? "" : "s"}`}
          aria-label={`${room.profile.name} guestbook, ${count} signatures`}
          onPointerDown={(ev) => ev.stopPropagation()}
          onClick={(ev) => {
            ev.stopPropagation();
            world.openProfile(room.slug, "guestbook");
          }}
        >
          <svg viewBox="0 0 64 60" width="64" height="60" aria-hidden="true">
            <defs>
              <linearGradient id={`vtc-glass-${room.slug}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#1d2633" stopOpacity=".96" />
                <stop offset="1" stopColor="#10151D" stopOpacity=".96" />
              </linearGradient>
            </defs>
            <path d="M32 33v24" stroke="#F4F1E9" strokeOpacity=".55" strokeWidth="1.5" />
            <ellipse cx="32" cy="57" rx="7" ry="2.2" fill="#10151D" opacity=".5" />
            <rect x="4.5" y="4.5" width="55" height="28" rx="8" fill={`url(#vtc-glass-${room.slug})`} stroke="var(--brand)" strokeWidth="1.5" />
            <path d="M10 8.5h44" stroke="#F4F1E9" strokeOpacity=".18" strokeWidth="1" strokeLinecap="round" />
            <g transform="translate(11 11.5) scale(.62)" fill="none" stroke="var(--brand)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 20h4L19 9a2.1 2.1 0 0 0-4-4L4 16z" />
            </g>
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

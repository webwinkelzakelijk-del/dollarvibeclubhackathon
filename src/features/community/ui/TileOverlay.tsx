"use client";
import { useEffect, useRef, useState } from "react";
import { useWorld } from "@/extensions/world-context";
import type { RoomProps } from "@/extensions/types";
import { isFresh, reducedMotion } from "../client";
import { applyWorldEvent, useCommunity } from "../store";
import { Coin } from "./Coin";

type Rain = { key: number; amount: number; name: string; coins: { x0: number; x1: number; y1: number; delay: number; dur: number }[] };

/**
 * Per room: a tiny guestbook signpost (count > 0) and coin rain when someone  donates.
 * Coordinates are in the 256x256 room-art box (floor diamond centre = 128,192).
 */
export function CommunityTileOverlay({ room }: RoomProps) {
  const world = useWorld();
  const { summary } = useCommunity();
  const count = summary?.guestbook[room.slug] ?? 0;
  const [rains, setRains] = useState<Rain[]>([]);
  const [bump, setBump] = useState(0);
  const prevCount = useRef(count);

  useEffect(() => {
    if (count > prevCount.current) setBump((b) => b + 1);
    prevCount.current = count;
  }, [count]);

  useEffect(
    () =>
      world.onWorldEvent((e) => {
        applyWorldEvent(e);
        if (e.type !== "community.donation" || e.payload.roomSlug !== room.slug || !isFresh(e)) return;
        const amount = Number(e.payload.amount) || 1;
        const n = reducedMotion() ? 0 : Math.min(28, 6 + Math.round(Math.sqrt(amount) * 3));
        const coins = Array.from({ length: n }, () => {
          // land on the floor diamond (box coords: centre 128,192; half-size 100x50)
          const u = Math.random() * 2 - 1;
          const v = (Math.random() * 2 - 1) * (1 - Math.abs(u));
          return { x0: u * 60 + (Math.random() * 40 - 20), x1: u * 90, y1: 192 + v * 42, delay: Math.random() * 0.9, dur: 1.3 + Math.random() * 0.7 };
        });
        const key = e.id || Date.now() + Math.random();
        setRains((r) => [...r.slice(-2), { key, amount, name: String(e.payload.donorName ?? "Someone"), coins }]);
        window.setTimeout(() => setRains((r) => r.filter((x) => x.key !== key)), 3400);
      }),
    [world, room.slug],
  );

  if (count === 0 && rains.length === 0) return null;
  return (
    // The host wraps every TileOverlay in a box already positioned at roomArtBox(room.x, room.y) (256x256, follows the tower height).
    <div className="vtc-tile">
      {count > 0 && (
        <button
          key={bump}
          type="button"
          className={`vtc-signpost${bump ? " vtc-bump" : ""}`}
          title={`Guestbook: ${count} signature${count === 1 ? "" : "s"} — click to read & sign`}
          aria-label={`${room.profile.name} guestbook, ${count} signatures`}
          onPointerDown={(ev) => ev.stopPropagation()}
          onClick={(ev) => {
            ev.stopPropagation();
            world.openProfile(room.slug, "guestbook");
          }}
        >
          <svg viewBox="0 0 58 66" width="58" height="66" aria-hidden="true">
            <path d="M27 30 L28.5 63 M31 30 L30.5 63" stroke="#F4F1E9" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M24 63 Q29 60.5 35 63" stroke="#F4F1E9" strokeWidth="2.2" fill="none" strokeLinecap="round" />
            <path d="M5 7.5 Q6 4 10 4.3 L49.5 3 Q54 3.4 53.6 7.8 L53 26 Q52.8 30.4 48.6 30.3 L9.5 31.6 Q5 31.6 5.2 27 Z" fill="#F2C06B" stroke="#10151D" strokeWidth="2.6" strokeLinejoin="round" />
            <path d="M5 7.5 Q6 4 10 4.3 L49.5 3 Q54 3.4 53.6 7.8 L53 26 Q52.8 30.4 48.6 30.3 L9.5 31.6 Q5 31.6 5.2 27 Z" fill="none" stroke="#F4F1E9" strokeWidth="1.1" transform="translate(-1.3 -1.3)" opacity=".9" />
            <path d="M10.5 22 q3 -6 5 -1 t5 -1" fill="none" stroke="#10151D" strokeWidth="1.6" strokeLinecap="round" />
            <text x="35" y="22.5" textAnchor="middle" fontSize={count > 99 ? 12 : 15} fontWeight="800" fill="#10151D" fontFamily="ui-sans-serif, system-ui">
              {count > 999 ? "999+" : count}
            </text>
          </svg>
        </button>
      )}
      {rains.map((r) => (
        <div className="vtc-rain" key={r.key}>
          <div className="vtc-rain-glow" />
          {r.coins.map((c, i) => (
            <span
              key={i}
              className="vtc-rain-coin"
              style={{ ["--x0" as string]: `${c.x0}px`, ["--x1" as string]: `${c.x1}px`, ["--y1" as string]: `${c.y1}px`, ["--delay" as string]: `${c.delay}s`, ["--dur" as string]: `${c.dur}s` }}
            >
              <Coin size={22} />
            </span>
          ))}
          <div className="vtc-rain-label">
            +{r.amount}
            <small>from {r.name}</small>
          </div>
        </div>
      ))}
    </div>
  );
}

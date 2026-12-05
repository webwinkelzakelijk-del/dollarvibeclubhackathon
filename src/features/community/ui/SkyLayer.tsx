"use client";
import dynamic from "next/dynamic";
import { useWorld } from "@/extensions/world-context";
import { plazaArtBox } from "@/lib/iso";
import { useCommunityBridge, useGoalStatus, useParty } from "../store";

/** The full celebration (light columns, rings, glints, banner) is only downloaded when a goal is reached. */
const Celebration = dynamic(() => import("./Celebration").then((m) => m.Celebration), { ssr: false });

/** Tribe Center: a calm lit-fountain glow once the community goal is reached, + the one-off celebration. */
export function CommunitySkyLayer() {
  const world = useWorld();
  useCommunityBridge(world);
  const status = useGoalStatus();
  const party = useParty();
  const lit = status === "reached";
  if (!lit && !party) return null;
  const box = plazaArtBox();
  return (
    <div className="vtc-sky" style={{ left: box.left, top: box.top, width: box.width, height: box.height }} aria-hidden={!party}>
      {lit && (
        <>
          <div className="vtc-fountain-lit" />
          {SPARKLES.map((s, i) => (
            <svg key={i} className="vtc-sparkle" style={{ left: `${s[0]}%`, top: `${s[1]}%`, ["--delay" as string]: `${s[2]}s` }} viewBox="0 0 10 10">
              <path d="M5 0 L6 4 L10 5 L6 6 L5 10 L4 6 L0 5 L4 4 Z" fill={i % 2 ? "#72C6BD" : "#F2C06B"} />
            </svg>
          ))}
        </>
      )}
      {party && <Celebration key={party.key} party={party} />}
    </div>
  );
}

const SPARKLES: [number, number, number][] = [
  [38, 66, 0],
  [62, 64, 0.6],
  [50, 58, 1.2],
  [30, 76, 1.7],
  [70, 77, 0.3],
  [45, 84, 0.9],
  [57, 85, 1.5],
];

"use client";
import { useEffect, useState } from "react";
import { useWorld } from "@/extensions/world-context";
import { plazaArtBox } from "@/lib/iso";
import { fmt, isFresh, reducedMotion } from "../client";
import { applyWorldEvent, useCommunity } from "../store";
import { Coin } from "./Coin";

export const CELEBRATE_EVENT = "vtc:celebrate";

/** Plaza (Tribe Center) celebration when the community goal is reached; the fountain stays lit afterwards. */
export function CommunitySkyLayer() {
  const world = useWorld();
  const { summary } = useCommunity();
  const goal = summary?.goal;
  const [party, setParty] = useState<{ key: number; title: string; target: number; finisher?: string } | null>(null);

  useEffect(() => {
    const start = (title: string, target: number, finisher?: string) => {
      const key = Date.now();
      setParty({ key, title, target, finisher });
      window.setTimeout(() => setParty((p) => (p?.key === key ? null : p)), 9500);
    };
    const off = world.onWorldEvent((e) => {
      applyWorldEvent(e);
      if (e.type === "community.goal_reached" && isFresh(e, 60_000)) {
        const g = e.payload.goal as { title?: string; target?: number } | undefined;
        start(g?.title ?? "Community goal", Number(g?.target) || 0, typeof e.payload.finisher === "string" ? e.payload.finisher : undefined);
        world.toast(`🎉 Goal reached: ${g?.title ?? "community goal"}! The Tribe Center fountain is lit.`, { tone: "celebrate", durationMs: 7000 });
      }
    });
    const onLocal = (ev: Event) => {
      const d = (ev as CustomEvent<{ title: string; target: number }>).detail;
      start(d.title, d.target);
    };
    window.addEventListener(CELEBRATE_EVENT, onLocal);
    return () => {
      off();
      window.removeEventListener(CELEBRATE_EVENT, onLocal);
    };
  }, [world]);

  const lit = goal?.status === "reached";
  if (!lit && !party) return null;
  const box = plazaArtBox();
  const rm = reducedMotion();
  return (
    <div className="vtc-sky" style={{ left: box.left, top: box.top, width: box.width, height: box.height }} aria-hidden={!party}>
      {lit && (
        <>
          <div className="vtc-fountain-lit" />
          {!rm &&
            SPARKLES.map((s, i) => (
              <svg key={i} className="vtc-sparkle" style={{ left: `${s[0]}%`, top: `${s[1]}%`, ["--delay" as string]: `${s[2]}s` }} viewBox="0 0 10 10">
                <path d="M5 0 L6 4 L10 5 L6 6 L5 10 L4 6 L0 5 L4 4 Z" fill={i % 2 ? "#72C6BD" : "#F2C06B"} />
              </svg>
            ))}
        </>
      )}
      {party && (
        <div className="vtc-celebrate" key={party.key} role="status">
          {!rm && (
            <>
              {JETS.map((j, i) => (
                <span key={`j${i}`} className="vtc-jet" style={{ ["--rot" as string]: `${j[0]}deg`, ["--delay" as string]: `${j[1]}s`, height: j[2] }} />
              ))}
              {[0, 0.5, 1.1].map((d) => (
                <span key={`r${d}`} className="vtc-ring" style={{ ["--delay" as string]: `${d}s` }} />
              ))}
              {BURST.map((b, i) => (
                <span key={`b${i}`} className="vtc-burst" style={{ ["--bx" as string]: `${b[0]}px`, ["--by" as string]: `${b[1]}px`, ["--delay" as string]: `${b[2]}s` }}>
                  {i % 3 === 0 ? (
                    <Coin size={16} />
                  ) : (
                    <svg viewBox="0 0 10 10" width="14" height="14">
                      <path d="M5 0 L6 4 L10 5 L6 6 L5 10 L4 6 L0 5 L4 4 Z" fill={i % 3 === 1 ? "#72C6BD" : "#F4F1E9"} />
                    </svg>
                  )}
                </span>
              ))}
            </>
          )}
          <div className="vtc-banner">
            <b>Fountain lit! ✦</b>
            <span>
              {party.title}
              {party.target ? ` — ${fmt(party.target)} Vibe coins pooled` : ""}
              {party.finisher ? ` · final coins by ${party.finisher}` : ""}
            </span>
          </div>
        </div>
      )}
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
const JETS: [number, number, number][] = [
  [0, 0, 240],
  [-14, 0.15, 190],
  [14, 0.15, 190],
  [-28, 0.3, 150],
  [28, 0.3, 150],
  [-7, 0.9, 210],
  [7, 0.9, 210],
];
const BURST: [number, number, number][] = Array.from({ length: 30 }, (_, i) => {
  const a = (i / 30) * Math.PI * 2;
  const r = 120 + ((i * 37) % 110);
  return [Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r * 0.6 - 90), ((i * 7) % 10) / 10];
});

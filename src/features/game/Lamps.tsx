"use client";
import { cellTop } from "@/lib/iso";
import { useGame } from "./store";
import { skyAt } from "./time";
import s from "./game.module.css";

/** Four plaza lamps at the plaza's edge midpoints; they light up at dusk. */
const SPOTS = [
  { x: 1, y: 0.12 },
  { x: 1.88, y: 1 },
  { x: 1, y: 1.88 },
  { x: 0.12, y: 1 },
];

export function Lamps() {
  const hour = useGame((u) => u.hourOverride ?? u.liveHour);
  const glow = skyAt(hour).glow;
  return (
    <>
      {SPOTS.map((sp, i) => {
        const p = cellTop(sp.x, sp.y);
        return (
          <div key={i} className={s.actor} style={{ transform: `translate(${p.x}px, ${p.y}px)`, zIndex: Math.round(p.y) + 10000 }}>
            <svg width="40" height="96" viewBox="0 0 40 96" style={{ position: "absolute", left: -20, top: -92, overflow: "visible" }} aria-hidden>
              <defs>
                <radialGradient id={`lampg${i}`}>
                  <stop offset="0" stopColor="#FFD58A" stopOpacity="0.85" />
                  <stop offset="0.45" stopColor="#F2C06B" stopOpacity="0.28" />
                  <stop offset="1" stopColor="#F2C06B" stopOpacity="0" />
                </radialGradient>
              </defs>
              {/* light pool on the floor */}
              <ellipse className={s.lampGlow} cx="20" cy="92" rx="46" ry="20" fill={`url(#lampg${i})`} opacity={glow * 0.8} style={{ mixBlendMode: "screen" }} />
              <ellipse cx="20" cy="92" rx="7" ry="3" fill="#000" opacity="0.35" />
              <path d="M20 92 V30" stroke="#F4F1E9" strokeWidth="2.4" strokeLinecap="round" />
              <path d="M14 92 H26" stroke="#F4F1E9" strokeWidth="2.4" strokeLinecap="round" />
              <path d="M12 30 H28 L25 14 H15 Z" fill="#10151D" stroke="#F4F1E9" strokeWidth="2.2" strokeLinejoin="round" />
              <path d="M13.5 30 H26.5 L24 16.5 H16 Z" fill="#F2C06B" opacity={0.15 + glow * 0.85} className={s.lampGlow} />
              <path d="M15 14 L20 9 L25 14" fill="none" stroke="#F4F1E9" strokeWidth="2.2" strokeLinejoin="round" />
              <circle className={`${s.lampGlow} ${glow > 0.1 ? s.flicker : ""}`} cx="20" cy="22" r="26" fill={`url(#lampg${i})`} opacity={glow} style={{ mixBlendMode: "screen" }} />
            </svg>
          </div>
        );
      })}
    </>
  );
}

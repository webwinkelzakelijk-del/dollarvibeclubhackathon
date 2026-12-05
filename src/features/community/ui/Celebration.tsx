"use client";
import "./base.css";
import "./celebrate.css";
import { fmt, reducedMotion } from "../client";
import type { Party } from "../store";
import { Coin } from "./Coin";

/** One-off plaza celebration (lazy chunk). Positioned inside the SkyLayer's plaza box. */
export function Celebration({ party }: { party: Party }) {
  const rm = reducedMotion();
  return (
    <div className="vtc-celebrate" role="status">
      {!rm && (
        <>
          {JETS.map((j, i) => (
            <span key={`j${i}`} className="vtc-jet" style={{ ["--rot" as string]: `${j[0]}deg`, ["--delay" as string]: `${j[1]}s`, height: j[2] }} />
          ))}
          {[0, 0.9].map((d) => (
            <span key={`r${d}`} className="vtc-ring" style={{ ["--delay" as string]: `${d}s` }} />
          ))}
          {BURST.map((b, i) => (
            <span key={`b${i}`} className="vtc-burst" style={{ ["--bx" as string]: `${b[0]}px`, ["--by" as string]: `${b[1]}px`, ["--delay" as string]: `${b[2]}s` }}>
              {i % 3 === 0 ? (
                <Coin size={14} />
              ) : (
                <svg viewBox="0 0 10 10" width="12" height="12">
                  <path d="M5 0 L6 4 L10 5 L6 6 L5 10 L4 6 L0 5 L4 4 Z" fill={i % 3 === 1 ? "#72C6BD" : "#F4F1E9"} />
                </svg>
              )}
            </span>
          ))}
        </>
      )}
      <div className="vtc-banner">
        <b>Community goal reached</b>
        <span>
          {party.title}
          {party.target ? ` · ${fmt(party.target)} tips pooled` : ""}
          {party.finisher ? ` · completed by ${party.finisher}` : ""}
        </span>
      </div>
    </div>
  );
}

const JETS: [number, number, number][] = [
  [0, 0, 240],
  [-14, 0.15, 190],
  [14, 0.15, 190],
  [-28, 0.3, 150],
  [28, 0.3, 150],
  [-7, 0.9, 210],
  [7, 0.9, 210],
];
const BURST: [number, number, number][] = Array.from({ length: 22 }, (_, i) => {
  const a = (i / 22) * Math.PI * 2;
  return [Math.round(Math.cos(a) * (90 + ((i * 37) % 90))), -Math.round(140 + ((i * 53) % 170)), ((i * 7) % 12) / 10];
});

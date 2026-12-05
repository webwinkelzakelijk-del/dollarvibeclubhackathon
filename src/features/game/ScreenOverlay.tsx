"use client";
import { useWorld } from "@/extensions/world-context";
import { rng } from "./grid";
import { useDaylight, useGame, useHydrated } from "./store";
import { accents } from "./time";
import s from "./game.module.css";

const STARS = (() => {
  const r = rng(42);
  return Array.from({ length: 40 }, () => ({ x: r() * 100, y: Math.pow(r(), 1.8) * 55, d: r() * 5, size: 1 + r() * 1.6, dur: 3 + r() * 4 }));
})();

/**
 * Night accents only: the host owns the day/night tint (`daylight`). Stars and a quiet moon fade in
 * as daylight drops; they sit near the top of the screen, away from the district.
 */
export function ScreenOverlay() {
  const world = useWorld();
  const daylight = useDaylight(world.daylight);
  const hour = useGame((u) => u.hourOverride ?? u.liveHour);
  const { stars } = accents(daylight);
  const hydrated = useHydrated();
  if (!hydrated || stars <= 0.01) return null;
  // The moon drifts across the top from 18:00 to 06:00.
  const t = Math.min(1, Math.max(0, ((hour - 18 + 24) % 24) / 12));
  const mx = 10 + t * 72;
  const my = 9 - Math.sin(t * Math.PI) * 4;
  return (
    <div className={s.sky} aria-hidden data-game-layer="night-sky" style={{ opacity: stars, transition: "opacity 1.2s ease" }}>
      <div style={{ position: "absolute", inset: 0 }}>
        {[0, 1, 2].map((g) => (
          <div key={g} className={s.starGroup} style={{ animationDelay: `${-g * 1.7}s`, animationDuration: `${3.4 + g * 1.3}s` }}>
            {STARS.map((st, i) =>
              i % 3 === g ? <span key={i} className={s.star} style={{ left: `${st.x}%`, top: `${st.y}%`, width: st.size, height: st.size, opacity: 0.55 + (st.d / 5) * 0.45 }} /> : null,
            )}
          </div>
        ))}
      </div>
      <div className={s.moon} style={{ left: `${mx}vw`, top: `${my}vh` }}>
        <svg width="40" height="40" viewBox="0 0 64 64" style={{ overflow: "visible" }}>
          <circle cx="32" cy="32" r="30" fill="#9DB4FF" opacity="0.07" />
          <path d="M38 12 A20 20 0 1 0 52 40 A16 16 0 0 1 38 12 Z" fill="#EDE8DC" opacity="0.9" />
        </svg>
      </div>
    </div>
  );
}

"use client";
import { useMemo } from "react";
import { useWorld } from "@/extensions/world-context";
import { rng } from "./grid";
import { useGame } from "./store";
import { rgb, skyAt } from "./time";
import { StampArt } from "./Passport";
import s from "./game.module.css";

const STARS = (() => {
  const r = rng(42);
  return Array.from({ length: 70 }, () => ({ x: r() * 100, y: Math.pow(r(), 1.6) * 70, d: r() * 4, s: 0.6 + r() * 1.1, dur: 2.2 + r() * 3 }));
})();

/** Day/night: tint follows the viewer's local time (or the scrubbed hour). */
export function ScreenOverlay() {
  const hour = useGame((u) => u.hourOverride ?? u.liveHour);
  const sky = useMemo(() => skyAt(hour), [hour]);
  // Moon arcs across the sky from 18:00 to 06:00, the sun from 06:00 to 18:00.
  const night = sky.phase === "night" || sky.phase === "dusk" || (sky.phase === "dawn" && hour < 6);
  const arcT = night ? (((hour - 18 + 24) % 24) / 12) : (hour - 6) / 12;
  const t = Math.min(1, Math.max(0, arcT));
  const bodyX = 8 + t * 74; // vw
  const bodyY = 16 - Math.sin(t * Math.PI) * 9; // vh
  return (
    <div className={s.sky} aria-hidden data-game-layer="sky" data-phase={sky.phase}>
      <div className={s.tint} style={{ backgroundColor: rgb(sky.tint), opacity: sky.tintA }} />
      <div className={s.haze} style={{ background: `linear-gradient(180deg, ${rgb(sky.haze, sky.hazeA * 1.6)} 0%, ${rgb(sky.haze, sky.hazeA * 0.4)} 45%, ${rgb(sky.haze, 0)} 100%)` }} />
      {sky.stars > 0.02 ? (
        <div style={{ position: "absolute", inset: 0, opacity: sky.stars, mixBlendMode: "screen", transition: "opacity .8s" }}>
          {STARS.map((st, i) => (
            <span
              key={i}
              className={s.star}
              style={{ left: `${st.x}%`, top: `${st.y}%`, width: 2.2 * st.s, height: 2.2 * st.s, animationDelay: `${-st.d}s`, animationDuration: `${st.dur}s` }}
            />
          ))}
        </div>
      ) : null}
      <div className={s.moon} style={{ left: `${bodyX}vw`, top: `${bodyY}vh`, opacity: night ? Math.max(0.25, sky.stars) : 0.55 * (1 - sky.stars) }}>
        <div className={s.moonFloat}>
          {night ? (
            <svg width="64" height="64" viewBox="0 0 64 64" style={{ overflow: "visible" }}>
              <circle cx="32" cy="32" r="34" fill="#9DB4FF" opacity="0.12" />
              <circle cx="32" cy="32" r="22" fill="#9DB4FF" opacity="0.12" />
              <path d="M38 12 A20 20 0 1 0 52 40 A16 16 0 0 1 38 12 Z" fill="#F4F1E9" stroke="#F4F1E9" strokeWidth="1.5" strokeLinejoin="round" />
              <circle cx="28" cy="34" r="2.6" fill="#C9C4B6" />
              <circle cx="34" cy="44" r="1.8" fill="#C9C4B6" />
            </svg>
          ) : (
            <svg width="72" height="72" viewBox="0 0 72 72" style={{ overflow: "visible", mixBlendMode: "screen" }}>
              <circle cx="36" cy="36" r="46" fill="#FFD58A" opacity="0.05" />
              <circle cx="36" cy="36" r="26" fill="#FFD58A" opacity="0.09" />
              <circle cx="36" cy="36" r="12" fill="#F2C06B" opacity="0.4" />
            </svg>
          )}
        </div>
      </div>
      <StampFx />
    </div>
  );
}

function StampFx() {
  const fx = useGame((u) => u.stampFx);
  const world = useWorld();
  if (!fx || Date.now() - fx.at > 2600) return null;
  const room = world.roomBySlug(fx.slug);
  if (!room) return null;
  return (
    <div key={fx.at} className={s.fxOut} style={{ position: "absolute", left: "50%", top: "38%", marginLeft: -90, width: 180, textAlign: "center" }}>
      <div style={{ position: "relative", width: 150, height: 150, margin: "0 auto" }}>
        <div className={s.ink} style={{ position: "absolute", inset: -10, borderRadius: "50%", border: "6px solid #F2C06B" }} />
        <div className={s.slam}>
          <StampArt room={room} size={150} stamped />
        </div>
      </div>
      <div style={{ marginTop: 8, font: "700 14px/1.2 var(--font-geist-sans), system-ui", color: "#F2C06B", textShadow: "0 2px 0 #10151D" }}>Passport stamped!</div>
    </div>
  );
}

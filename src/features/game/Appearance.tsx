"use client";
import { useWorld } from "@/extensions/world-context";
import { STYLES, STYLE_LABELS, TONES, TONE_LABELS, type Look } from "./looks";
import { Silhouette } from "./art";
import { game, setUi, useGame } from "./store";
import { sendPresence } from "./net";
import s from "./game.module.css";

const glass = "border border-[#F4F1E9]/12 bg-[#10151D]/78 shadow-[0_10px_30px_rgba(0,0,0,0.35)] backdrop-blur-xl";

/** Appearance picker — loaded on first open (next/dynamic). */
export default function AppearancePanel() {
  const world = useWorld();
  const look = useGame((u) => u.look);
  const set = (l: Look) => {
    setUi({ look: l });
    sendPresence({ force: true });
  };
  const next = typeof location !== "undefined" ? encodeURIComponent(location.pathname + location.search) : "%2F";
  return (
    <div className={`${glass} ${s.popIn} w-[min(300px,calc(100vw-28px))] rounded-2xl p-4 text-[#F4F1E9]`}>
      <div className="flex items-center gap-3">
        <div className="grid h-[76px] w-[56px] place-items-end justify-center rounded-xl bg-gradient-to-b from-[#E9E4DA] to-[#CFC8BA] pb-1">
          <Silhouette look={look} size={0.95} />
        </div>
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#F4F1E9]/45">You appear as</p>
          <p className="truncate text-[14px] font-semibold">{game().sim.me.name}</p>
          {!world.viewer ? (
            <p className="text-[11px] text-[#F4F1E9]/50">
              <a className="text-[#F2C06B] hover:underline" href={`/login?next=${next}`}>
                Sign in
              </a>{" "}
              to use your name
            </p>
          ) : null}
        </div>
      </div>
      <p className="mb-2 mt-4 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#F4F1E9]/45">Tone</p>
      <div className="flex flex-wrap gap-2">
        {TONES.map((c, i) => (
          <button
            key={c}
            type="button"
            title={TONE_LABELS[i]}
            aria-label={TONE_LABELS[i]}
            aria-pressed={look.tone === i}
            onClick={() => set({ ...look, tone: i })}
            className={`h-7 w-7 rounded-full border ${look.tone === i ? "border-[#F2C06B] ring-2 ring-[#F2C06B]/40" : "border-[#F4F1E9]/25"}`}
            style={{ background: c }}
          />
        ))}
      </div>
      <p className="mb-2 mt-4 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#F4F1E9]/45">Style</p>
      <div className="grid grid-cols-4 gap-2">
        {STYLES.map((st) => (
          <button
            key={st}
            type="button"
            title={STYLE_LABELS[st]}
            aria-label={STYLE_LABELS[st]}
            aria-pressed={look.style === st}
            onClick={() => set({ ...look, style: st })}
            className={`flex h-[64px] flex-col items-center justify-end rounded-xl pb-1 ${look.style === st ? "bg-[#E9E4DA] ring-2 ring-[#F2C06B]" : "bg-[#E9E4DA]/55 hover:bg-[#E9E4DA]/80"}`}
          >
            <Silhouette look={{ ...look, style: st }} size={0.72} />
          </button>
        ))}
      </div>
    </div>
  );
}


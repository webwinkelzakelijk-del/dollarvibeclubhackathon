"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useWorld } from "@/extensions/world-context";
import { REACTIONS, REACTION_LABELS, STYLES, STYLE_LABELS, TONES, TONE_LABELS, type Look } from "./looks";
import { ReactionArt, Silhouette, SunMoon } from "./art";
import { emote } from "./engine";
import { game, setUi, useDaylight, useGame, useHydrated } from "./store";
import { accents, daylightAt, fmtHour, phaseOf } from "./time";
import { Minimap } from "./Minimap";
import { PlacesPanel } from "./Passport";
import s from "./game.module.css";

const glass = "border border-[#F4F1E9]/12 bg-[#10151D]/78 shadow-[0_10px_30px_rgba(0,0,0,0.35)] backdrop-blur-xl";
const iconBtn =
  "grid h-9 w-9 place-items-center rounded-lg text-[#F4F1E9]/85 transition-colors hover:bg-white/[0.07] hover:text-[#F4F1E9] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#F2C06B]";
type Panel = NonNullable<ReturnType<typeof game>["ui"]["panel"]>;
const toggle = (p: Panel) => setUi((u) => ({ panel: u.panel === p ? null : p }));

/** Time of day: follows the local clock; a slider previews any hour via the host's daylight override. */
function TimePanel() {
  const world = useWorld();
  const override = useGame((u) => u.hourOverride);
  const live = useGame((u) => u.liveHour);
  const hour = override ?? live;
  const raf = useRef<number | null>(null);
  const stop = () => {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = null;
  };
  useEffect(() => stop, []);
  const setHour = (h: number | null) => {
    setUi({ hourOverride: h });
    world.setDaylightOverride?.(h === null ? null : daylightAt(h));
  };
  const preview = () => {
    stop();
    const start = performance.now();
    const from = hour;
    const step = (t: number) => {
      const k = (t - start) / 16000;
      if (k >= 1) {
        setHour(from);
        raf.current = null;
        return;
      }
      setHour((from + k * 24) % 24);
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };
  return (
    <div className={`${glass} ${s.popIn} w-[264px] rounded-2xl p-4 text-[#F4F1E9]`}>
      <div className="flex items-baseline justify-between">
        <span className="text-[13px] font-medium capitalize text-[#F4F1E9]/80">{phaseOf(hour)}</span>
        <span className="text-[20px] font-semibold tabular-nums tracking-tight">{fmtHour(hour)}</span>
      </div>
      <input
        type="range"
        min={0}
        max={23.99}
        step={0.05}
        value={hour}
        aria-label="Time of day"
        onChange={(e) => {
          stop();
          setHour(Number(e.target.value));
        }}
        className="mt-3 w-full accent-[#F2C06B]"
      />
      <div className="mt-1 flex justify-between text-[10px] tabular-nums text-[#F4F1E9]/40">
        <span>00:00</span>
        <span>06:00</span>
        <span>12:00</span>
        <span>18:00</span>
        <span>24:00</span>
      </div>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={preview} className="flex-1 rounded-lg border border-[#F4F1E9]/15 px-2 py-2 text-[12px] font-medium hover:bg-white/[0.06]">
          Preview 24 hours
        </button>
        <button
          type="button"
          onClick={() => {
            stop();
            setHour(null);
          }}
          disabled={override === null}
          className="flex-1 rounded-lg bg-[#F2C06B] px-2 py-2 text-[12px] font-semibold text-[#10151D] disabled:bg-[#F4F1E9]/10 disabled:text-[#F4F1E9]/40"
        >
          Live · {fmtHour(live)}
        </button>
      </div>
      <p className="mt-3 text-[11px] leading-snug text-[#F4F1E9]/45">The district follows your local time. Signs and windows light up at dusk.</p>
    </div>
  );
}

function AppearancePanel() {
  const world = useWorld();
  const look = useGame((u) => u.look);
  const set = (l: Look) => {
    setUi({ look: l });
    import("./net").then((m) => m.sendPresence({ force: true }));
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

function ReactionsBar() {
  return (
    <div className={`${glass} ${s.popIn} flex items-center gap-1 rounded-xl p-1`}>
      {REACTIONS.map((id, i) => (
        <button
          key={id}
          type="button"
          title={`${REACTION_LABELS[id]} (${i + 1})`}
          aria-label={`${REACTION_LABELS[id]} (key ${i + 1})`}
          onClick={() => {
            emote(id);
            setUi({ panel: null });
          }}
          className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[12px] text-[#F4F1E9]/85 hover:bg-white/[0.07]"
        >
          <ReactionArt id={id} size={17} color={id === "heart" ? "#F2C06B" : "#F4F1E9"} />
          <span className="hidden sm:inline">{REACTION_LABELS[id]}</span>
        </button>
      ))}
    </div>
  );
}

function useCoarse() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia("(pointer: coarse)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia("(pointer: coarse)").matches,
    () => false,
  );
}

/** Visitors HUD, docked bottom-right: hint, time of day, reactions, appearance, follow, places, minimap. */
export function Hud() {
  const world = useWorld();
  const panel = useGame((u) => u.panel);
  const follow = useGame((u) => u.follow);
  const hour = useGame((u) => u.hourOverride ?? u.liveHour);
  const previewing = useGame((u) => u.hourOverride !== null);
  const stamps = useGame((u) => u.stamps);
  const hintSeen = useGame((u) => u.hintSeen);
  const look = useGame((u) => u.look);
  const coarse = useCoarse();
  const night = accents(useDaylight(world.daylight)).night;
  const visited = world.rooms.filter((r) => stamps[r.slug]).length;
  const hydrated = useHydrated();

  useEffect(() => {
    if (hintSeen) return;
    const t = setTimeout(() => setUi({ hintSeen: true }), 14000);
    return () => clearTimeout(t);
  }, [hintSeen]);

  if (!hydrated) return null;
  return (
    <div data-game-ui data-interactive className="pointer-events-auto flex flex-col items-end gap-2 text-[#F4F1E9]" onPointerDown={(e) => e.stopPropagation()}>
      {!hintSeen ? (
        <div className={`${glass} ${s.popIn} flex max-w-[min(330px,calc(100vw-28px))] items-start gap-2 rounded-xl px-3 py-2 text-[12px] leading-snug text-[#F4F1E9]/85`}>
          <span>
            {coarse ? (
              <>You&apos;re on the map. Tap the plaza to walk; tap a place to visit it.</>
            ) : (
              <>
                You&apos;re on the map. Click the plaza or double-click to walk · <b className="font-semibold text-[#F4F1E9]">WASD</b> · <b className="font-semibold text-[#F4F1E9]">E</b> to visit ·{" "}
                <b className="font-semibold text-[#F4F1E9]">1–3</b> reactions
              </>
            )}
          </span>
          <button type="button" aria-label="Dismiss hint" onClick={() => setUi({ hintSeen: true })} className="-mr-1 px-1 text-[#F4F1E9]/45 hover:text-[#F4F1E9]">
            ×
          </button>
        </div>
      ) : null}

      {panel === "clock" ? <TimePanel /> : null}
      {panel === "avatar" ? <AppearancePanel /> : null}
      {panel === "emote" ? <ReactionsBar /> : null}

      <div className={`${glass} flex items-center gap-0.5 rounded-xl p-1`}>
        <button
          type="button"
          onClick={() => toggle("clock")}
          aria-label={`Time of day ${fmtHour(hour)}`}
          title="Time of day"
          className={`${iconBtn} w-auto gap-1.5 px-2 ${panel === "clock" ? "bg-white/[0.08]" : ""}`}
          style={{ display: "flex" }}
        >
          <SunMoon night={night} size={16} />
          <span className={`text-[12px] font-medium tabular-nums ${previewing ? "text-[#F2C06B]" : ""}`}>{fmtHour(hour)}</span>
        </button>
        <span className="mx-0.5 h-5 w-px bg-[#F4F1E9]/12" />
        <button type="button" onClick={() => toggle("emote")} aria-label="Reactions" title="Reactions (1–3)" className={`${iconBtn} ${panel === "emote" ? "bg-white/[0.08]" : ""}`}>
          <ReactionArt id="wave" size={18} />
        </button>
        <button type="button" onClick={() => toggle("avatar")} aria-label="Your appearance" title="Your appearance" className={`${iconBtn} overflow-hidden ${panel === "avatar" ? "bg-white/[0.08]" : ""}`}>
          <Silhouette look={look} size={0.46} />
        </button>
        <button
          type="button"
          onClick={() => setUi((u) => ({ follow: !u.follow }))}
          aria-pressed={follow}
          aria-label="Camera follows you"
          title="Camera follows you"
          className={`${iconBtn} ${follow ? "bg-[#72C6BD]/20 text-[#72C6BD] hover:text-[#72C6BD]" : ""}`}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
            <circle cx="12" cy="12" r="3" />
            <circle cx="12" cy="12" r="7.5" />
            <path d="M12 1.8V4.5M12 19.5v2.7M1.8 12h2.7M19.5 12h2.7" />
          </svg>
        </button>
      </div>

      <div className="flex items-end gap-2">
        <button
          type="button"
          onClick={() => toggle("passport")}
          className={`${glass} flex h-10 items-center gap-2 rounded-xl px-3 text-[12.5px] font-medium hover:border-[#F2C06B]/50`}
          aria-label={`Places you've been: ${visited} of ${world.rooms.length}`}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#F2C06B" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 21s-7-6.1-7-11.2A7 7 0 0 1 19 9.8C19 14.9 12 21 12 21Z" />
            <circle cx="12" cy="9.8" r="2.4" />
          </svg>
          <span className="hidden sm:inline">Places you&apos;ve been</span>
          <span className="tabular-nums text-[#F4F1E9]/60">
            {visited}/{world.rooms.length}
          </span>
        </button>
        <Minimap />
      </div>

      <PlacesPanel />
    </div>
  );
}

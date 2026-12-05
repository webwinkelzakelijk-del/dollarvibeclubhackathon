"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useWorld } from "@/extensions/world-context";
import { AVATAR_COLORS, EMOTES, EMOTE_LABELS, HATS, HAT_LABELS, type Look } from "./looks";
import { AvatarArt, EmoteArt, SunMoon } from "./art";
import { emote, input } from "./engine";
import { game, setUi, useGame } from "./store";
import { fmtHour, phaseOf } from "./time";
import { Minimap } from "./Minimap";
import { PassportBook } from "./Passport";
import s from "./game.module.css";

const glass = "border border-[#F4F1E9]/15 bg-[#121a2c]/85 shadow-[0_8px_30px_rgba(0,0,0,0.45)] backdrop-blur-md";
const iconBtn = "grid h-10 w-10 place-items-center rounded-xl transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F2C06B]";

function togglePanel(p: NonNullable<ReturnType<typeof game>["ui"]["panel"]>) {
  setUi((u) => ({ panel: u.panel === p ? null : p }));
}

function ClockPanel() {
  const override = useGame((u) => u.hourOverride);
  const live = useGame((u) => u.liveHour);
  const hour = override ?? live;
  const playing = useRef<number | null>(null);
  useEffect(() => () => void (playing.current && cancelAnimationFrame(playing.current)), []);
  const play = () => {
    if (playing.current) cancelAnimationFrame(playing.current);
    const start = performance.now();
    const from = hour;
    const step = (t: number) => {
      const k = (t - start) / 14000;
      if (k >= 1) {
        setUi({ hourOverride: from });
        playing.current = null;
        return;
      }
      setUi({ hourOverride: (from + k * 24) % 24 });
      playing.current = requestAnimationFrame(step);
    };
    playing.current = requestAnimationFrame(step);
  };
  return (
    <div className={`${glass} ${s.popIn} w-[260px] rounded-2xl p-3 text-[#F4F1E9]`}>
      <div className="mb-1 flex items-baseline justify-between">
        <span className="text-sm font-semibold capitalize">{phaseOf(hour)}</span>
        <span className="font-mono text-lg tabular-nums">{fmtHour(hour)}</span>
      </div>
      <input
        type="range"
        min={0}
        max={23.99}
        step={0.05}
        value={hour}
        aria-label="Scrub the time of day"
        onChange={(e) => {
          if (playing.current) cancelAnimationFrame(playing.current);
          playing.current = null;
          setUi({ hourOverride: Number(e.target.value) });
        }}
        className="w-full accent-[#F2C06B]"
      />
      <div className="mt-1 flex justify-between text-[10px] text-[#8b97a3]">
        <span>00</span>
        <span>06</span>
        <span>12</span>
        <span>18</span>
        <span>24</span>
      </div>
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={play} className="flex-1 rounded-lg bg-[#F2C06B] px-2 py-1.5 text-xs font-bold text-[#10151D]">
          Play a day
        </button>
        <button
          type="button"
          onClick={() => {
            if (playing.current) cancelAnimationFrame(playing.current);
            playing.current = null;
            setUi({ hourOverride: null });
          }}
          disabled={override === null}
          className="flex-1 rounded-lg border border-[#F4F1E9]/25 px-2 py-1.5 text-xs font-semibold disabled:opacity-40"
        >
          Back to live ({fmtHour(live)})
        </button>
      </div>
      <p className="mt-2 text-[10.5px] leading-snug text-[#8b97a3]">The sky follows your local time. Lamps and windows light up at dusk.</p>
    </div>
  );
}

function AvatarPanel() {
  const world = useWorld();
  const look = useGame((u) => u.look);
  const set = (l: Look) => {
    setUi({ look: l });
    import("./net").then((m) => m.sendPresence({ force: true }));
  };
  const name = game().sim.me.name;
  const next = typeof location !== "undefined" ? encodeURIComponent(location.pathname + location.search) : "%2F";
  return (
    <div className={`${glass} ${s.popIn} w-[min(300px,calc(100vw-24px))] rounded-2xl p-3 text-[#F4F1E9]`}>
      <div className="flex items-center gap-3">
        <div className="grid h-[84px] w-[64px] place-items-end justify-center rounded-xl bg-[#E9DFC9]">
          <AvatarArt look={look} size={0.95} />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold">{name}</p>
          {world.viewer ? (
            <p className="text-[11px] text-[#8b97a3]">Shown to everyone online</p>
          ) : (
            <p className="text-[11px] text-[#8b97a3]">
              <a className="text-[#F2C06B] underline" href={`/login?next=${next}`}>
                Sign in
              </a>{" "}
              to walk around with your own name
            </p>
          )}
        </div>
      </div>
      <p className="mb-1 mt-3 text-[11px] font-semibold uppercase tracking-wider text-[#8b97a3]">Colour</p>
      <div className="flex flex-wrap gap-1.5">
        {AVATAR_COLORS.map((c, i) => (
          <button
            key={c}
            type="button"
            aria-label={`Colour ${i + 1}`}
            aria-pressed={look.color === i}
            onClick={() => set({ ...look, color: i })}
            className={`h-8 w-8 rounded-full border-2 ${look.color === i ? "border-[#F4F1E9] ring-2 ring-[#F2C06B]" : "border-[#10151D]"}`}
            style={{ background: c }}
          />
        ))}
      </div>
      <p className="mb-1 mt-3 text-[11px] font-semibold uppercase tracking-wider text-[#8b97a3]">Hat</p>
      <div className="grid grid-cols-4 gap-1.5">
        {HATS.map((h) => (
          <button
            key={h}
            type="button"
            title={HAT_LABELS[h]}
            aria-label={HAT_LABELS[h]}
            aria-pressed={look.hat === h}
            onClick={() => set({ ...look, hat: h })}
            className={`flex h-[58px] items-end justify-center overflow-hidden rounded-xl ${look.hat === h ? "bg-[#E9DFC9] ring-2 ring-[#F2C06B]" : "bg-[#E9DFC9]/60 hover:bg-[#E9DFC9]/85"}`}
          >
            <div style={{ marginBottom: -26 }}>
              <AvatarArt look={{ ...look, hat: h }} size={0.85} />
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

function EmoteRadial() {
  const R = 78;
  return (
    <div className="pointer-events-none absolute bottom-1/2 left-1/2 h-0 w-0">
      {EMOTES.map((id, i) => {
        const ang = Math.PI * (1.12 + (i / (EMOTES.length - 1)) * 0.76); // fan over the top
        const x = Math.cos(ang) * R;
        const y = Math.sin(ang) * R - 14;
        return (
          <button
            key={id}
            type="button"
            title={`${EMOTE_LABELS[id]} (${i + 1})`}
            aria-label={`${EMOTE_LABELS[id]} (key ${i + 1})`}
            onClick={() => {
              emote(id);
              setUi({ panel: null });
            }}
            className={`${glass} ${s.radialItem} pointer-events-auto absolute grid h-11 w-11 place-items-center rounded-full hover:scale-110`}
            style={{ left: x - 22, top: y - 22, animationDelay: `${i * 30}ms`, transition: "transform .15s" }}
          >
            <EmoteArt id={id} size={28} animate={false} />
            <span className="absolute -bottom-1 -right-1 grid h-4 w-4 place-items-center rounded-full bg-[#F2C06B] text-[9px] font-bold text-[#10151D]">{i + 1}</span>
          </button>
        );
      })}
    </div>
  );
}

function Joystick() {
  const knob = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const R = 44;
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy);
    if (d > R) {
      dx = (dx / d) * R;
      dy = (dy / d) * R;
    }
    input.joyX = dx / R;
    input.joyY = dy / R;
    if (knob.current) knob.current.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  const end = () => {
    input.joyX = 0;
    input.joyY = 0;
    setActive(false);
    if (knob.current) knob.current.style.transform = "translate(0,0)";
  };
  useEffect(() => end, []);
  return createPortal(
    <div
      data-game-ui
      role="application"
      aria-label="Joystick: drag to walk"
      className="fixed bottom-[236px] left-3 z-[45] grid h-[112px] w-[112px] sm:bottom-[120px] sm:left-4 touch-none select-none place-items-center rounded-full border-2 border-[#F4F1E9]/30 bg-[#121a2c]/60 backdrop-blur-sm"
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        setActive(true);
        move(e);
      }}
      onPointerMove={(e) => active && move(e)}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 124 124" aria-hidden>
        <path d="M62 14 l-6 7 h12 Z M62 110 l-6 -7 h12 Z M14 62 l7 -6 v12 Z M110 62 l-7 -6 v12 Z" fill="#F4F1E9" opacity="0.55" />
      </svg>
      <div ref={knob} className="h-14 w-14 rounded-full border-2 border-[#10151D] bg-[#F4F1E9] shadow-[0_4px_0_#566675]" style={{ transition: active ? "none" : "transform .18s ease-out" }} />
    </div>,
    document.body,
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

/** Game HUD, docked bottom-right: hint, time, emotes, avatar, walk mode, follow, passport, minimap. */
export function Hud() {
  const world = useWorld();
  const panel = useGame((u) => u.panel);
  const walkMode = useGame((u) => u.walkMode);
  const follow = useGame((u) => u.follow);
  const hour = useGame((u) => u.hourOverride ?? u.liveHour);
  const scrubbing = useGame((u) => u.hourOverride !== null);
  const humans = useGame((u) => u.humans);
  const stamps = useGame((u) => u.stamps);
  const hintSeen = useGame((u) => u.hintSeen);
  const look = useGame((u) => u.look);
  const coarse = useCoarse();
  const phase = phaseOf(hour);
  const stampedCount = world.rooms.filter((r) => stamps[r.slug]).length;

  useEffect(() => {
    if (hintSeen) return;
    const t = setTimeout(() => setUi({ hintSeen: true }), 15000);
    return () => clearTimeout(t);
  }, [hintSeen]);

  return (
    <div data-game-ui className="pointer-events-auto flex flex-col items-end gap-2 text-[#F4F1E9]" onPointerDown={(e) => e.stopPropagation()}>
      {!hintSeen ? (
        <div className={`${glass} ${s.popIn} flex max-w-[min(340px,calc(100vw-24px))] items-start gap-2 rounded-2xl px-3 py-2 text-[12px] leading-snug`}>
          <span>
            {coarse ? (
              <>
                <b className="text-[#F2C06B]">Tap the plaza</b> to walk, tap a room to step in. Turn on <b className="text-[#F2C06B]">Walk mode</b> for the joystick and tap-anywhere walking.
              </>
            ) : (
              <>
                <b className="text-[#F2C06B]">Click the plaza</b> or double-click anywhere to walk · <b>WASD</b>/arrows · <b>E</b> enter · <b>1–5</b> emotes · <b>Walk mode</b>: every click walks.
              </>
            )}
          </span>
          <button type="button" aria-label="Dismiss hint" onClick={() => setUi({ hintSeen: true })} className="-mr-1 px-1 text-[#8b97a3] hover:text-white">
            ×
          </button>
        </div>
      ) : null}

      {panel === "clock" ? <ClockPanel /> : null}
      {panel === "avatar" ? <AvatarPanel /> : null}

      <div className={`${glass} relative flex items-center gap-0.5 rounded-2xl p-1`}>
        <button
          type="button"
          onClick={() => togglePanel("clock")}
          aria-label={`Time of day: ${phase} ${fmtHour(hour)}. Open the day/night scrubber`}
          className={`${iconBtn} w-auto gap-1.5 px-2 ${panel === "clock" ? "bg-white/10" : ""}`}
          style={{ display: "flex" }}
        >
          <SunMoon night={phase === "night" || phase === "dusk"} />
          <span className={`font-mono text-xs tabular-nums ${scrubbing ? "text-[#F2C06B]" : ""}`}>{fmtHour(hour)}</span>
        </button>
        <div className="relative">
          {panel === "emote" ? <EmoteRadial /> : null}
          <button type="button" onClick={() => togglePanel("emote")} aria-label="Emotes (keys 1-5)" title="Emotes (1–5)" className={`${iconBtn} ${panel === "emote" ? "bg-white/10" : ""}`}>
            <EmoteArt id="wave" size={24} animate={false} />
          </button>
        </div>
        <button type="button" onClick={() => togglePanel("avatar")} aria-label="Change your avatar" title="Your avatar" className={`${iconBtn} overflow-hidden ${panel === "avatar" ? "bg-white/10" : ""}`}>
          <AvatarArt look={look} size={0.8} headOnly />
        </button>
        <button
          type="button"
          onClick={() => setUi((u) => ({ walkMode: !u.walkMode }))}
          aria-pressed={walkMode}
          aria-label="Walk mode: every tap walks, rooms open with E"
          title="Walk mode"
          className={`${iconBtn} ${walkMode ? "bg-[#F2C06B] text-[#10151D] hover:bg-[#F2C06B]" : ""}`}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="13" cy="4.5" r="2" />
            <path d="M9 21 L11.5 14.5 L14 17 V21 M7.5 11 L10.5 8 H14 L16.5 11.5 L19 12.5 M11.5 14.5 L12.5 9" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => setUi((u) => ({ follow: !u.follow }))}
          aria-pressed={follow}
          aria-label="Camera follows your avatar"
          title="Follow camera"
          className={`${iconBtn} ${follow ? "bg-[#72C6BD] text-[#10151D] hover:bg-[#72C6BD]" : ""}`}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden>
            <circle cx="12" cy="12" r="3.2" />
            <path d="M12 2.5 V6 M12 18 V21.5 M2.5 12 H6 M18 12 H21.5" />
            <circle cx="12" cy="12" r="7.5" opacity="0.6" />
          </svg>
        </button>
        <span className="ml-0.5 hidden items-center gap-1.5 rounded-xl px-2 text-xs sm:flex" title="Visitors walking around right now">
          <span className="h-2 w-2 rounded-full bg-[#5fd38d] shadow-[0_0_6px_#5fd38d]" />
          {humans} here
        </span>
      </div>

      <div className="flex items-end gap-2">
        <button
          type="button"
          onClick={() => togglePanel("passport")}
          className="flex h-11 items-center gap-2 rounded-2xl bg-gradient-to-b from-[#F7CF85] to-[#E2A94A] pl-2 pr-3 font-bold text-[#10151D] shadow-[0_4px_0_#8a6420] active:translate-y-[2px] active:shadow-[0_2px_0_#8a6420]"
          aria-label={`Tribe Passport: ${stampedCount} of ${world.rooms.length} rooms stamped`}
        >
          <svg width="22" height="26" viewBox="0 0 34 40" aria-hidden>
            <rect x="2" y="2" width="30" height="36" rx="4" fill="#10151D" />
            <circle cx="17" cy="17" r="7.5" fill="none" stroke="#F2C06B" strokeWidth="2" />
            <path d="M9.5 17 H24.5 M17 9.5 C13 14 13 20 17 24.5 C21 20 21 14 17 9.5" fill="none" stroke="#F2C06B" strokeWidth="1.6" />
          </svg>
          <span className="hidden text-sm sm:inline">Tribe Passport</span>
          <span className="rounded-lg bg-[#10151D]/15 px-1.5 text-xs tabular-nums">
            {stampedCount}/{world.rooms.length}
          </span>
        </button>
        <Minimap />
      </div>

      <PassportBook />
      {walkMode && coarse ? <Joystick /> : null}
    </div>
  );
}

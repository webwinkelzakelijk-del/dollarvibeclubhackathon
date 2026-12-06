"use client";
/**
 * C-6 VIBE TRIBE HOME SCREEN — the landing stage between the CRT boot and the district map.
 *
 *   <HoloHome rooms={rooms} online={n} onEnter={(slug) => showMapAndPulse(slug)} onGone={(slug) => setEntry(...)} />
 *
 * H-TV: the hero is a futuristic TV (./tv.ts) whose screen is the LIVE city map (the map engine presents through it,
 * far above C-8's clouds). Scroll / wheel / swipe up / ENTER push the camera into the glass (eased, reversible until
 * committed); when the glass fills the viewport the presenter is removed and the map simply carries on: no cut.
 * Without a map (still loading) the copy shows alone and the TV powers on when the map arrives; `tv={null}` falls
 * back to the old monument (./stage.ts).
 * Before H-TV: a hero monument (./stage.ts: our stacked-tile mark as a rotating hologram) on a dark stage, the brief's question as
 * the headline, one intro line, live stats (rooms open, launches this week, people online), and four chamfered
 * options: ENTER THE DISTRICT (dive into the monument -> the map's kinetic pulse), OPEN YOUR ROOM (/pricing), FOR
 * AGENTS / CONNECT (/docs/agents), LATEST LAUNCHES (a panel; a pick enters the district and opens that room).
 * HUD chrome: the HOLO top bar (logo, nav, login/join, menu) and the sound toggle (home ambience on).
 * "Skip intro" is remembered (localStorage vt_home_skip); the host reads it with homeSkipped().
 * Window events for the audio lane (C-7): "vt:home" with detail.phase = "in" | "enter" | "gone".
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LiveRoom } from "@/lib/rooms";
import { HudFrame, SoundToggle, TopBar } from "../hud";
import { Button, Glyph, Sq } from "../primitives";
import { holoGsap, useHoloEntrance } from "../motion";
import { holoSound, sfxProps } from "../sound";
import { prefersReducedMotion } from "../../tokens";
import type { HomeStage } from "./stage";
import type { HomeTv, TvMap } from "./tv";
import type gsap from "gsap";
import "./home.css";

export const HOME_SKIP_KEY = "vt_home_skip";

/** the visitor ticked "Skip intro" on an earlier visit (?boot=1 / ?home=1 always show it) */
export function homeSkipped(): boolean {
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get("boot") === "1" || q.get("home") === "1") return false;
    return localStorage.getItem(HOME_SKIP_KEY) === "1";
  } catch {
    return false;
  }
}

export type HomeLaunch = { id: string; title: string; roomSlug: string | null; roomName: string | null; startsAt: string; durationMinutes?: number; cancelled?: boolean };

export type HomeProps = {
  rooms: LiveRoom[];
  /** people online (presence), >= 1 */
  online: number;
  /** the dive is half-way: the host un-hides the map, reveals it and plays the kinetic pulse (slug: a launch pick) */
  onEnter: (slug: string | null) => void;
  /** the home stage is gone: the host moves on (how-to or map, then the room for a slug) */
  onGone: (slug: string | null) => void;
  /** F-3: "Take the tour · Start here": the same dive as ENTER, then the host starts the guided city tour */
  onTour?: () => void;
  /** H-TV: the map engine to present through the TV (undefined = still loading, null = no TV: the old monument) */
  tv?: (TvMap & { reveal?: (o?: { fromHome?: boolean; ms?: number }) => Promise<void>; kineticPulse?: (s?: number, d?: number, r?: number) => void; camera3?: { setInputLocked: (l: boolean) => void } }) | null;
  /** H-TV: the TV is drawing on the map canvas (the host shows the canvas while the map is otherwise held) */
  onTvLive?: (on: boolean) => void;
};

/** what the host hands the home to present the live map through the TV */
export type HomeTvHost = NonNullable<HomeProps["tv"]>;

/**
 * After the handover the map owns the wheel, and its convention is wheel-down = zoom OUT: the rest of the gesture that
 * pushed into the TV must not pull the camera straight back up. Eat wheel events until the gesture rests (a 260 ms
 * gap, 1.6 s at most); the next deliberate scroll drives the map as usual.
 */
function swallowWheelMomentum() {
  let quiet = 0;
  const end = () => {
    window.clearTimeout(quiet);
    window.clearTimeout(cap);
    window.removeEventListener("wheel", eat, true);
  };
  const eat = (e: WheelEvent) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    window.clearTimeout(quiet);
    quiet = window.setTimeout(end, 260);
  };
  const cap = window.setTimeout(end, 1600);
  quiet = window.setTimeout(end, 260);
  window.addEventListener("wheel", eat, { capture: true, passive: false });
}

/** wheel px for the whole dive (Lenis-like feel: smooth, eased; snaps past 40 % when the wheel rests) */
const WHEEL_SPAN = 1100;

const emit = (phase: "in" | "enter" | "gone") => {
  try {
    window.dispatchEvent(new CustomEvent("vt:home", { detail: { phase } }));
  } catch {}
};

function when(l: HomeLaunch, now: number) {
  const s = Date.parse(l.startsAt);
  const e = s + (l.durationMinutes ?? 60) * 60_000;
  if (now >= s && now <= e) return { live: true, label: "Live now" };
  const d = new Date(s);
  const day = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return { live: false, label: `${day} · ${time}` };
}

export function HoloHome({ rooms, online, onEnter, onGone, onTour, tv: tvMap, onTvLive }: HomeProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const glRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HomeStage | null>(null);
  const [glFailed, setGlFailed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const leavingRef = useRef(false);
  const [panel, setPanel] = useState(false);
  const [launches, setLaunches] = useState<HomeLaunch[] | null>(null);
  const [now, setNow] = useState(0);
  const [skip, setSkip] = useState(false);
  const onEnterRef = useRef(onEnter);
  const onGoneRef = useRef(onGone);
  const onTvLiveRef = useRef(onTvLive);
  useEffect(() => {
    onEnterRef.current = onEnter;
    onGoneRef.current = onGone;
    onTvLiveRef.current = onTvLive;
  });
  const tvRef = useRef<HomeTv | null>(null);
  const [hasTv, setHasTv] = useState(false);
  const slugRef = useRef<string | null>(null);

  useHoloEntrance(rootRef, { delay: prefersReducedMotion() ? 0 : 0.45, stagger: 0.07 });

  /* ---------------- the old monument stage: only when there is no map to present through (tv === null) */
  const monument = tvMap === null;
  useEffect(() => {
    if (!monument) return;
    const canvas = glRef.current!;
    let disposed = false;
    let stage: HomeStage | null = null;
    const n = navigator as Navigator & { deviceMemory?: number };
    const lowPower = (n.hardwareConcurrency ?? 8) <= 4 || (n.deviceMemory ?? 8) <= 4 || document.documentElement.getAttribute("data-holo-tier") === "0";
    const layout = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const tall = w / h < 0.9;
      const phoneish = w < 900;
      stage?.setSize(w, h, tall ? { x: 0.5, y: 0.27 } : phoneish ? { x: 0.5, y: 0.36 } : { x: 0.66, y: 0.5 });
    };
    import("./stage")
      .then(({ createHomeStage }) => {
        if (disposed) return;
        stage = createHomeStage(canvas, { reducedMotion: prefersReducedMotion(), lowPower });
        if (!stage) return setGlFailed(true);
        stageRef.current = stage;
        layout();
        void stage.intro();
      })
      .catch(() => setGlFailed(true));
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      stage?.setPointer((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
    };
    const onVis = () => stage?.setActive(!document.hidden);
    window.addEventListener("resize", layout);
    window.addEventListener("pointermove", onMove);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      disposed = true;
      window.removeEventListener("resize", layout);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVis);
      stage?.dispose();
      stageRef.current = null;
    };
  }, [monument]);

  useEffect(() => emit("in"), []);

  /* ---------------- H-TV: the TV on the map canvas (once the map is there) */
  const tvMapRef = useRef(tvMap);
  useEffect(() => {
    tvMapRef.current = tvMap;
  });
  const commitRef = useRef<() => void>(() => {});
  const tvReady = !!tvMap;
  useEffect(() => {
    const m = tvMapRef.current;
    if (!m) return;
    let disposed = false;
    let tv: HomeTv | null = null;
    const n = navigator as Navigator & { deviceMemory?: number };
    const lowPower = (n.hardwareConcurrency ?? 8) <= 4 || (n.deviceMemory ?? 8) <= 4 || document.documentElement.getAttribute("data-holo-tier") === "0";
    const layout = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const tall = w / h < 0.9;
      const phoneish = w < 900;
      tv?.setSize(w, h, tall ? { x: 0.5, y: 0.28 } : phoneish ? { x: 0.5, y: 0.34 } : { x: 0.7, y: 0.47 });
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      tv?.setPointer((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
    };
    let pulsed = false;
    import("./tv")
      .then(({ createHomeTv }) => {
        if (disposed) return;
        tv = createHomeTv(m, { reducedMotion: prefersReducedMotion(), lowPower });
        tvRef.current = tv;
        // e2e probe (e2e/tv-shots.mjs): drive / read the dive
        (window as unknown as { __vtHomeTv?: HomeTv }).__vtHomeTv = tv;
        m.camera3?.setInputLocked(true);
        layout();
        setHasTv(true);
        onTvLiveRef.current?.(true);
        // the city assembles on the screen as the tube powers on
        void m.reveal?.({ fromHome: true, ms: 1400 });
        void tv.powerOn();
        const root = rootRef.current;
        tv.onProgress((p) => {
          root?.style.setProperty("--tv-p", p.toFixed(4));
          root?.classList.toggle("is-diving", p > 0.12);
          // the handover: whoosh + the map's kinetic pulse spanning the moment the glass fills the view
          if (!pulsed && p > 0.8) {
            pulsed = true;
            holoSound.play("whoosh");
            m.kineticPulse?.(0.95, 1.15, 0.85);
          } else if (pulsed && p < 0.55) pulsed = false;
        });
        tv.onCommit(() => commitRef.current());
      })
      .catch(() => {});
    window.addEventListener("resize", layout);
    window.addEventListener("pointermove", onMove);
    return () => {
      disposed = true;
      window.removeEventListener("resize", layout);
      window.removeEventListener("pointermove", onMove);
      if (tv) {
        tv.dispose();
        m.camera3?.setInputLocked(false);
        onTvLiveRef.current?.(false);
      }
      tvRef.current = null;
      delete (window as unknown as { __vtHomeTv?: HomeTv }).__vtHomeTv;
    };
  }, [tvReady]);

  /* ---------------- H-TV: scroll / wheel / swipe / keys drive the dive (reversible until the glass fills the view) */
  const snapRef = useRef<gsap.core.Tween | null>(null);
  const driveTo = useCallback((to: number, duration: number, ease = "power2.inOut") => {
    const tv = tvRef.current;
    if (!tv) return;
    snapRef.current?.kill();
    const proxy = { v: tv.target() };
    snapRef.current = holoGsap().to(proxy, { v: to, duration, ease, onUpdate: () => tv.setTarget(proxy.v) });
  }, []);
  useEffect(() => {
    if (!hasTv) return;
    let snapT = 0;
    const settle = (threshold: number) => {
      const tv = tvRef.current;
      if (!tv || leavingRef.current) return;
      const t = tv.target();
      if (t >= threshold) driveTo(1, 0.9 * (1 - t) + 0.35, "power2.out");
      else if (t > 0) driveTo(0, 0.6, "power2.out");
    };
    const nudge = (d: number) => {
      const tv = tvRef.current;
      if (!tv || leavingRef.current) return;
      snapRef.current?.kill();
      if (d > 0) setPanel(false);
      tv.setTarget(tv.target() + d);
      window.clearTimeout(snapT);
      snapT = window.setTimeout(() => settle(0.4), 240);
    };
    const onWheel = (e: WheelEvent) => {
      if ((e.target as Element | null)?.closest?.(".vt-home-panel")) return;
      e.preventDefault();
      const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * window.innerHeight : e.deltaY;
      nudge(Math.max(-160, Math.min(160, px)) / WHEEL_SPAN);
    };
    let ty = 0;
    let t0 = 0;
    let swiping = false;
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || (e.target as Element | null)?.closest?.(".vt-home-panel")) return;
      ty = e.touches[0].clientY;
      t0 = tvRef.current?.target() ?? 0;
      swiping = false;
    };
    const onTouchMove = (e: TouchEvent) => {
      const tv = tvRef.current;
      if (!tv || e.touches.length !== 1 || leavingRef.current || !ty) return;
      const dy = ty - e.touches[0].clientY; // finger up = forward
      if (!swiping && Math.abs(dy) < 10) return;
      swiping = true;
      e.preventDefault();
      snapRef.current?.kill();
      tv.setTarget(t0 + dy / (window.innerHeight * 0.55));
    };
    const onTouchEnd = () => {
      if (swiping) settle(0.25);
      swiping = false;
      ty = 0;
    };
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowDown" || e.key === "PageDown" || (e.key === " " && tag !== "BUTTON" && tag !== "A")) {
        e.preventDefault();
        nudge(0.22);
      } else if ((e.key === "ArrowUp" || e.key === "PageUp") && (tvRef.current?.target() ?? 0) > 0) {
        e.preventDefault();
        nudge(-0.22);
      }
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onTouchEnd);
    window.addEventListener("touchcancel", onTouchEnd);
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(snapT);
      snapRef.current?.kill();
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
      window.removeEventListener("keydown", onKey);
    };
  }, [hasTv, driveTo]);

  /* ---------------- data: launches (this week + the panel), the remembered skip choice */
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the persisted choice once on mount
      setSkip(localStorage.getItem(HOME_SKIP_KEY) === "1");
    } catch {}
    setNow(Date.now());
    let off = false;
    fetch("/api/launches", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { now?: string; launches?: HomeLaunch[] } | null) => {
        if (off || !d) return;
        if (d.now) setNow(Date.parse(d.now));
        setLaunches((d.launches ?? []).filter((l) => !l.cancelled));
      })
      .catch(() => setLaunches([]));
    return () => {
      off = true;
    };
  }, []);

  const week = useMemo(() => {
    if (!launches || !now) return null;
    const span = 7 * 864e5;
    return launches.filter((l) => Math.abs(Date.parse(l.startsAt) - now) <= span).length;
  }, [launches, now]);
  const latest = useMemo(() => {
    if (launches && launches.length) {
      return [...launches]
        .sort((a, b) => Math.abs(Date.parse(a.startsAt) - now) - Math.abs(Date.parse(b.startsAt) - now))
        .slice(0, 5)
        .map((l) => ({ key: l.id, slug: l.roomSlug, title: l.title, by: l.roomName ?? "Vibe Tribe", ...when(l, now) }));
    }
    // no launches: the newest rooms in the district
    return [...rooms]
      .sort((a, b) => Date.parse(b.placedAt ?? "0") - Date.parse(a.placedAt ?? "0"))
      .slice(0, 5)
      .map((r) => ({ key: r.id, slug: r.slug, title: r.profile.name, by: r.profile.tagline ?? "New room", live: false, label: "New room" }));
  }, [launches, rooms, now]);

  /* ---------------- ENTER: dive into the monument, the map takes over half-way */
  /* the glass filled the viewport: the map takes over in the very next frame (no fade: the image is the same) */
  useEffect(() => {
    commitRef.current = () => {
      if (leavingRef.current) return;
      leavingRef.current = true;
      const slug = slugRef.current;
      tvRef.current?.release();
      tvMapRef.current?.camera3?.setInputLocked(false);
      swallowWheelMomentum();
      onTvLiveRef.current?.(false);
      setLeaving(true);
      emit("enter");
      onEnterRef.current(slug);
      emit("gone");
      onGoneRef.current(slug);
    };
  });
  const enter = useCallback((slug: string | null = null) => {
    if (leavingRef.current) return;
    if (tvRef.current) {
      // H-TV: the same dive as scrolling, driven to the end (a launch pick opens its room after the handover)
      slugRef.current = slug;
      setPanel(false);
      driveTo(1, prefersReducedMotion() ? 0 : 1.9, "power2.inOut");
      return;
    }
    leavingRef.current = true;
    setLeaving(true);
    setPanel(false);
    holoSound.play("whoosh");
    emit("enter");
    const root = rootRef.current;
    const finish = () => {
      emit("gone");
      onGoneRef.current(slug);
    };
    if (!root || prefersReducedMotion()) {
      onEnterRef.current(slug);
      finish();
      return;
    }
    const g = holoGsap();
    g.to(root.querySelectorAll(".vt-home-copy > *, .vt-home-stats, .vt-home-foot, .holo-hud"), {
      autoAlpha: 0,
      y: -18,
      duration: 0.42,
      stagger: 0.03,
      ease: "power2.in",
    });
    const mid = () => {
      onEnterRef.current(slug);
      // the stage dissolves onto the revealed city (the map's kinetic pulse plays underneath)
      g.to(root, { autoAlpha: 0, duration: 0.55, ease: "power1.out", onComplete: finish });
    };
    const st = stageRef.current;
    if (st) void st.dive(mid);
    else g.delayedCall(0.35, mid);
  }, [driveTo]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && panel) setPanel(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panel]);

  const toggleSkip = () => {
    const next = !skip;
    setSkip(next);
    try {
      if (next) localStorage.setItem(HOME_SKIP_KEY, "1");
      else localStorage.removeItem(HOME_SKIP_KEY);
    } catch {}
  };

  const stat = (v: number | null) => (v == null ? "--" : String(v).padStart(2, "0"));

  return (
    <div
      ref={rootRef}
      className={`holo vt-home${leaving ? " is-leaving" : ""}${glFailed ? " is-flat" : ""}${monument ? "" : " has-tv"}${hasTv ? " is-tv-on" : ""}`}
      role="region"
      aria-label="Vibe Tribe home"
    >
      {monument && <canvas ref={glRef} className="vt-home-gl" aria-hidden />}
      {monument && glFailed && (
        <svg className="vt-home-mark" viewBox="0 0 120 70" aria-hidden>
          <path d="M34 10 L58 22 L34 34 L10 22 Z M62 30 L86 42 L62 54 L38 42 Z" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      )}
      <div className="vt-home-vignette" aria-hidden />
      <div className="vt-home-scan" aria-hidden />

      {/* H-TV: everything that fades away as the camera pushes into the glass (driven by --tv-p, no React per frame) */}
      <div className="vt-home-ui">
      <HudFrame top={<TopBar logoVariant="filled" />} className="vt-home-hud" />

      <main className="vt-home-copy">
        <p className="holo-label vt-home-eyebrow" data-holo-in="fade">
          <Sq size={6} className="holo-teal vt-home-live" /> Vibe Tribe <span className="holo-dim">{"//"}</span> business district <span className="holo-dim">{"//"}</span>{" "}
          <span className="holo-teal">on air</span>
        </p>
        <h1 className="vt-home-title" data-holo-split>
          <span className="vt-home-q">&ldquo;</span>Can I show you my project?<span className="vt-home-q">&rdquo;</span>
        </h1>
        <p className="vt-home-intro" data-holo-in="up">
          A living business district where every brand gets its own building. Visit, meet the owner, try or buy.
        </p>
        <nav className="vt-home-actions" aria-label="Start" data-holo-in="up">
          <div className="vt-home-row1">
            <Button variant="primary" size="lg" cut="tr bl" glyph className="vt-home-enter" onClick={() => enter(null)} sfx="click" autoFocus>
              Enter the district
            </Button>
            {onTour && (
              // F-3 guided city tour: first-visit "Start here" for judges
              <Button
                variant="line"
                size="lg"
                cut="tl br"
                className="vt-home-tour"
                onClick={() => {
                  onTour();
                  enter(null);
                }}
              >
                Take the tour <span className="holo-howto-tour-tag">Start here</span>
              </Button>
            )}
          </div>
          <Link href="/pricing" className="holo-btn holo-btn-lg holo-btn-gold holo-cut holo-cut-tr vt-home-opt" {...sfxProps()}>
            <Sq size={5} />
            <span>Open your room</span>
          </Link>
          <Link href="/docs/agents" className="holo-btn holo-btn-lg holo-btn-glass holo-cut holo-cut-tr holo-hair vt-home-opt" {...sfxProps()}>
            <Glyph kind="list" />
            <span>For agents / Connect</span>
          </Link>
          <Button variant="glass" size="lg" cut="tr" glyph="menu" className="vt-home-opt" aria-expanded={panel} aria-controls="vt-home-launches" onClick={() => setPanel((p) => !p)}>
            Latest launches
          </Button>
        </nav>
      </main>

      <dl className="vt-home-stats" data-holo-in="up">
        <div>
          <dt className="holo-label holo-label-sm holo-dim">Rooms open</dt>
          <dd className="vt-home-num">{stat(rooms.length)}</dd>
        </div>
        <div>
          <dt className="holo-label holo-label-sm holo-dim">Launches this week</dt>
          <dd className="vt-home-num holo-gold">{stat(week)}</dd>
        </div>
        <div>
          <dt className="holo-label holo-label-sm holo-dim">People online</dt>
          <dd className="vt-home-num holo-teal">
            <i className="vt-home-pulse" aria-hidden />
            {stat(Math.max(1, online))}
          </dd>
        </div>
      </dl>

      {panel && (
        <section id="vt-home-launches" className="vt-home-panel holo-cut holo-cut-tl holo-cut-br holo-hair holo-glass" aria-label="Latest launches">
          <header>
            <span className="holo-label">
              <Sq size={5} className="holo-gold" /> {launches && launches.length ? "Latest launches" : "Newest rooms"}
            </span>
            <button type="button" className="holo-label holo-dim vt-home-x" onClick={() => setPanel(false)} aria-label="Close latest launches">
              Close ×
            </button>
          </header>
          <ul>
            {latest.map((l, i) => (
              <li key={l.key}>
                <button type="button" disabled={!l.slug} onClick={() => enter(l.slug)} {...sfxProps()}>
                  <span className="holo-num holo-dim">{String(i + 1).padStart(3, "0")}</span>
                  <span className="vt-home-li">
                    <strong>{l.title}</strong>
                    <span className="holo-dim">{l.by}</span>
                  </span>
                  <span className={`holo-label holo-label-sm ${l.live ? "holo-teal" : "holo-gold"}`}>{l.label}</span>
                </button>
              </li>
            ))}
            {!latest.length && <li className="holo-dim vt-home-empty">Nothing scheduled yet.</li>}
          </ul>
        </section>
      )}

      <div className="vt-home-foot" data-holo-in="fade">
        <button type="button" className={`vt-home-skip holo-label holo-label-sm${skip ? " is-on" : ""}`} aria-pressed={skip} onClick={toggleSkip}>
          <i aria-hidden /> Skip intro next time
        </button>
        <SoundToggle ambient />
      </div>
      {hasTv && (
        <p className="vt-home-hint holo-label holo-label-sm" aria-hidden>
          <i /> Scroll to enter
        </p>
      )}
      </div>
    </div>
  );
}

export default HoloHome;

"use client";
/**
 * HOME 3 — the clean home between the CRT boot and the district map.
 *
 *   <HoloHome rooms={rooms} online={n} onEnter={() => showMap()} onGone={(slug) => setEntry(...)} tv={engine.map} />
 *
 * The whole viewport is one curved CRT screen (./strip.ts draws it on the map canvas, through the map engine's
 * presenter hook). Inside: a tiny top bar, ONE headline (the active frame's name) with ONE line under it, and a curved
 * 3D film strip of frames: first THE DISTRICT (the live map from above the clouds), then the brand rooms (the brief's
 * ten first, then members' and featured demo rooms). Arrows + dots, drag / swipe / sideways wheel / arrow keys move it
 * (GSAP inertia). Clicking the active frame, Enter, or scrolling down dives INTO it: the frame fills the screen and
 * becomes the map (district: lands above the clouds, the descent carries on; brand: the map camera is already flying to
 * its building, then the host opens its room view). /p/<slug> deep links never pass through here.
 *
 * Kept from the earlier homes: "Skip intro next time" (localStorage vt_home_skip, read by the host with homeSkipped()),
 * the sound toggle (home ambience), and the window events for the audio lane: "vt:home" detail.phase "in" | "enter" | "gone".
 * Without a presenter (`tv === null`) a flat DOM reel stands in for the 3D strip; the same actions work.
 */
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { LiveRoom } from "@/lib/rooms";
import { SoundToggle } from "../hud";
import { HoloLogo } from "../logo";
import { holoGsap } from "../motion";
import { holoSound, sfxProps } from "../sound";
import { prefersReducedMotion } from "../../tokens";
import type { HomeStrip, StripItem, StripMap } from "./strip";
import type gsap from "gsap";
import { SplitText } from "gsap/SplitText";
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

export type HomeProps = {
  rooms: LiveRoom[];
  /** people online (presence), >= 1 (kept for the host's signature; the clean home shows no stats) */
  online: number;
  /** the dive handed over: the host un-hides the map (slug: the brand frame that was entered) */
  onEnter: (slug: string | null) => void;
  /** the home is gone: the host moves on (how-to or map, then the room for a slug) */
  onGone: (slug: string | null) => void;
  /** F-3 tour hook (kept for the host's signature; the clean home has no tour button) */
  onTour?: () => void;
  /** the map engine to present through (undefined = still loading, null = no presenter: the flat reel) */
  tv?: (StripMap & { reveal?: (o?: { fromHome?: boolean; ms?: number }) => Promise<void>; kineticPulse?: (s?: number, d?: number, r?: number) => void; camera3?: { setInputLocked: (l: boolean) => void } }) | null;
  /** the strip is drawing on the map canvas (the host shows the canvas while the map is otherwise held) */
  onTvLive?: (on: boolean) => void;
};

/** what the host hands the home to present the live map through */
export type HomeTvHost = NonNullable<HomeProps["tv"]>;

/** at most this many rooms on the strip (after the district frame) */
const MAX_ROOMS = 15;
/** wheel px for the whole dive (smooth, eased; snaps past 40 % when the wheel rests) */
const WHEEL_SPAN = 1100;

/**
 * After the handover the map owns the wheel, and its convention is wheel-down = zoom OUT: the rest of the gesture that
 * pushed into the frame must not pull the camera straight back up. Eat wheel events until the gesture rests.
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

const emit = (phase: "in" | "enter" | "gone") => {
  try {
    window.dispatchEvent(new CustomEvent("vt:home", { detail: { phase } }));
  } catch {}
};

/** the frames: THE DISTRICT, then the brief's ten brands, then members' rooms, then featured demo brands */
function buildItems(rooms: LiveRoom[]): StripItem[] {
  const brief = rooms.filter((r) => r.isSeed && !r.isDemo);
  const members = rooms.filter((r) => !r.isSeed && !r.isDemo);
  const demos = rooms.filter((r) => r.isDemo);
  const picked = [...brief, ...members, ...demos].slice(0, MAX_ROOMS);
  return [
    { kind: "district", key: "district" },
    ...picked.map(
      (r): StripItem => ({
        kind: "room",
        key: r.id,
        slug: r.slug,
        name: r.profile.name,
        category: r.profile.category || "Brand",
        demo: !!r.isDemo,
        thumb: r.thumbUrl2x || r.thumbUrl,
        x: r.x,
        y: r.y,
        room: r,
      }),
    ),
  ];
}

const isUi = (t: EventTarget | null) => !!(t as Element | null)?.closest?.("a, button, input, textarea, [data-home-ui]");

export function HoloHome({ rooms, onEnter, onGone, tv: tvMap, onTvLive }: HomeProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const lineRef = useRef<HTMLButtonElement>(null);
  const [leaving, setLeaving] = useState(false);
  const leavingRef = useRef(false);
  const [skip, setSkip] = useState(false);
  const [active, setActive] = useState(0);
  const activeRef = useRef(0);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const onEnterRef = useRef(onEnter);
  const onGoneRef = useRef(onGone);
  const onTvLiveRef = useRef(onTvLive);
  useEffect(() => {
    onEnterRef.current = onEnter;
    onGoneRef.current = onGone;
    onTvLiveRef.current = onTvLive;
  });
  const stripRef = useRef<HomeStrip | null>(null);
  const [hasStrip, setHasStrip] = useState(false);
  const slugRef = useRef<string | null>(null);

  // the frame list is fixed for the life of the home (a room approved meanwhile shows on the map, not here)
  const roomsKey = rooms.length ? "y" : "n";
  // eslint-disable-next-line react-hooks/exhaustive-deps -- built once the rooms are there
  const items = useMemo(() => buildItems(rooms), [roomsKey]);
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  });
  const n = items.length;
  const cur = items[Math.min(active, n - 1)] ?? items[0];

  useEffect(() => emit("in"), []);
  const flatReel = tvMap === null;

  /* ---------------- the strip on the map canvas (once the map is there) */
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
    let strip: HomeStrip | null = null;
    const nav = navigator as Navigator & { deviceMemory?: number };
    const lowPower = (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4 || document.documentElement.getAttribute("data-holo-tier") === "0";
    const layout = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      strip?.setSize(w, h, w < 700 || w / h < 0.9);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      strip?.setPointer((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
    };
    let pulsed = false;
    import("./strip")
      .then(({ createHomeStrip }) => {
        if (disposed) return;
        strip = createHomeStrip(m, itemsRef.current, { reducedMotion: prefersReducedMotion(), lowPower });
        stripRef.current = strip;
        m.camera3?.setInputLocked(true);
        layout();
        // start one frame to the right and glide in (the strip turns into place as the picture comes up)
        strip.state.offset = prefersReducedMotion() ? 0 : -1.6;
        setHasStrip(true);
        onTvLiveRef.current?.(true);
        void m.reveal?.({ fromHome: true, ms: 1400 });
        void strip.powerOn();
        if (!prefersReducedMotion()) holoGsap().to(strip.state, { offset: 0, duration: 1.8, ease: "power3.out", delay: 0.1 });
        strip.onActive((i) => {
          activeRef.current = i;
          setActive(i);
        });
        const root = rootRef.current;
        strip.onProgress((p) => {
          root?.style.setProperty("--dive", p.toFixed(4));
          root?.classList.toggle("is-diving", p > 0.08);
          if (!pulsed && p > 0.8) {
            pulsed = true;
            holoSound.play("whoosh");
            m.kineticPulse?.(0.95, 1.15, 0.85);
          } else if (pulsed && p < 0.55) pulsed = false;
        });
        strip.onCommit(() => commitRef.current());
      })
      .catch(() => {});
    window.addEventListener("resize", layout);
    window.addEventListener("pointermove", onMove);
    return () => {
      disposed = true;
      window.removeEventListener("resize", layout);
      window.removeEventListener("pointermove", onMove);
      if (strip) {
        strip.dispose();
        m.camera3?.setInputLocked(false);
        onTvLiveRef.current?.(false);
      }
      stripRef.current = null;
    };
  }, [tvReady]);

  /* ---------------- carousel: go to a frame (shortest way round), with GSAP easing */
  const navRef = useRef<gsap.core.Tween | null>(null);
  const go = useCallback(
    (i: number, duration = 0.85) => {
      const s = stripRef.current;
      const k = ((i % n) + n) % n;
      if (!s) {
        activeRef.current = k;
        setActive(k);
        return;
      }
      const o = s.state.offset;
      let d = k - (((Math.round(o) % n) + n) % n);
      d -= n * Math.floor(d / n + 0.5);
      navRef.current?.kill();
      navRef.current = holoGsap().to(s.state, { offset: Math.round(o) + d, duration: prefersReducedMotion() ? 0 : duration, ease: "power3.out" });
    },
    [n],
  );
  const step = useCallback(
    (d: number) => {
      holoSound.play("click", { gain: 0.6 });
      go(activeRef.current + d);
    },
    [go],
  );

  /* ---------------- the dive (reversible until the frame fills the view) */
  const diveRef = useRef<gsap.core.Tween | null>(null);
  const driveTo = useCallback((to: number, duration: number, ease = "power2.inOut") => {
    const s = stripRef.current;
    if (!s) return;
    diveRef.current?.kill();
    const proxy = { v: s.target() };
    diveRef.current = holoGsap().to(proxy, { v: to, duration, ease, onUpdate: () => s.setTarget(proxy.v) });
  }, []);
  /** lock the diving frame: the nearest one, pulled square to the front */
  const arm = useCallback(
    (i: number) => {
      const s = stripRef.current;
      if (!s) return;
      if (s.target() > 0.001) return;
      const it = itemsRef.current[i];
      slugRef.current = it && it.kind === "room" ? it.slug : null;
      s.setDiveItem(i);
      go(i, 0.5);
    },
    [go],
  );

  useEffect(() => {
    commitRef.current = () => {
      if (leavingRef.current) return;
      leavingRef.current = true;
      const slug = slugRef.current;
      stripRef.current?.release();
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

  const enter = useCallback(
    (i: number) => {
      if (leavingRef.current) return;
      const it = itemsRef.current[i];
      const slug = it && it.kind === "room" ? it.slug : null;
      if (stripRef.current) {
        arm(i);
        driveTo(1, prefersReducedMotion() ? 0 : 1.9, "power2.inOut");
        return;
      }
      // the flat reel: a plain fade onto the map
      leavingRef.current = true;
      setLeaving(true);
      holoSound.play("whoosh");
      emit("enter");
      onEnterRef.current(slug);
      const root = rootRef.current;
      const finish = () => {
        emit("gone");
        onGoneRef.current(slug);
      };
      if (!root || prefersReducedMotion()) return finish();
      holoGsap().to(root, { autoAlpha: 0, duration: 0.55, ease: "power1.out", onComplete: finish });
    },
    [arm, driveTo],
  );
  const enterRef = useRef(enter);
  useEffect(() => {
    enterRef.current = enter;
  });

  /* ---------------- input: drag / swipe (carousel or dive), wheel (sideways = carousel, down = dive), keys, taps */
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let snapT = 0;
    const settle = (threshold: number) => {
      const s = stripRef.current;
      if (!s || leavingRef.current) return;
      const t = s.target();
      if (t >= threshold) driveTo(1, 0.9 * (1 - t) + 0.35, "power2.out");
      else if (t > 0) driveTo(0, 0.6, "power2.out");
    };
    const nudge = (d: number) => {
      const s = stripRef.current;
      if (!s || leavingRef.current) return;
      if (d > 0) arm(activeRef.current);
      diveRef.current?.kill();
      s.setTarget(s.target() + d);
      window.clearTimeout(snapT);
      snapT = window.setTimeout(() => settle(0.4), 240);
    };
    let wheelSnap = 0;
    const onWheel = (e: WheelEvent) => {
      if (leavingRef.current) return;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
      const dx = (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * unit;
      const dy = e.shiftKey ? 0 : e.deltaY * unit;
      const s = stripRef.current;
      if (Math.abs(dx) > Math.abs(dy)) {
        if (!s) {
          window.clearTimeout(wheelSnap);
          wheelSnap = window.setTimeout(() => step(dx > 0 ? 1 : -1), 60);
          return;
        }
        if (s.target() > 0.001) return;
        navRef.current?.kill();
        s.state.offset += Math.max(-120, Math.min(120, dx)) / (s.frameWidthPx() * 1.1);
        window.clearTimeout(wheelSnap);
        wheelSnap = window.setTimeout(() => go(Math.round(s.state.offset), 0.55), 140);
        return;
      }
      if (!s) return;
      if (dy < 0 && s.target() <= 0) return;
      nudge(Math.max(-160, Math.min(160, dy)) / WHEEL_SPAN);
    };
    // pointer: decide the axis after a few px
    let id = -1;
    let x0 = 0;
    let y0 = 0;
    let o0 = 0;
    let t0 = 0;
    let axis: "" | "x" | "y" = "";
    let lastX = 0;
    let lastT = 0;
    let vel = 0;
    const onDown = (e: PointerEvent) => {
      if (leavingRef.current || id !== -1 || isUi(e.target) || e.button > 0) return;
      id = e.pointerId;
      x0 = lastX = e.clientX;
      y0 = e.clientY;
      lastT = performance.now();
      vel = 0;
      axis = "";
      o0 = stripRef.current?.state.offset ?? 0;
      t0 = stripRef.current?.target() ?? 0;
    };
    const onMovePtr = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - x0;
      const dy = e.clientY - y0;
      if (!axis) {
        if (Math.hypot(dx, dy) < 8) return;
        axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
        try {
          root.setPointerCapture(id);
        } catch {}
        navRef.current?.kill();
        if (axis === "y" && e.pointerType !== "mouse") arm(activeRef.current);
      }
      const s = stripRef.current;
      if (!s) return;
      if (axis === "x" && s.target() <= 0.001) {
        s.state.offset = o0 - dx / s.frameWidthPx();
        const now = performance.now();
        const dt = Math.max(1, now - lastT);
        vel = vel * 0.6 + (-(e.clientX - lastX) / s.frameWidthPx() / dt) * 1000 * 0.4;
        lastX = e.clientX;
        lastT = now;
      } else if (axis === "y" && e.pointerType !== "mouse") {
        diveRef.current?.kill();
        s.setTarget(t0 + -dy / (window.innerHeight * 0.55));
      }
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = -1;
      const s = stripRef.current;
      if (!axis) {
        // a tap: the active frame dives, another frame comes to the front
        const i = s ? s.pick(e.clientX, e.clientY) : -1;
        if (i < 0) return;
        if (i === activeRef.current) enterRef.current(i);
        else {
          holoSound.play("click", { gain: 0.6 });
          go(i);
        }
        return;
      }
      if (axis === "x" && s) {
        const proj = s.state.offset + Math.max(-3, Math.min(3, vel * 0.22));
        go(Math.round(proj), 0.7);
      } else if (axis === "y") settle(0.25);
      axis = "";
    };
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || leavingRef.current) return;
      const onControl = tag === "BUTTON" || tag === "A";
      if (e.key === "ArrowRight") {
        e.preventDefault();
        step(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        step(-1);
      } else if (e.key === "Enter" && !onControl) {
        e.preventDefault();
        enterRef.current(activeRef.current);
      } else if (e.key === "ArrowDown" || e.key === "PageDown" || (e.key === " " && !onControl)) {
        e.preventDefault();
        if (stripRef.current) nudge(0.22);
        else enterRef.current(activeRef.current);
      } else if ((e.key === "ArrowUp" || e.key === "PageUp") && (stripRef.current?.target() ?? 0) > 0) {
        e.preventDefault();
        nudge(-0.22);
      }
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    root.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMovePtr);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(snapT);
      window.clearTimeout(wheelSnap);
      diveRef.current?.kill();
      navRef.current?.kill();
      window.removeEventListener("wheel", onWheel);
      root.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMovePtr);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", onKey);
    };
  }, [arm, driveTo, go, step]);

  /* ---------------- e2e probe (e2e/home-clean-shots.mjs) */
  useEffect(() => {
    const w = window as unknown as { __vtHome?: unknown };
    w.__vtHome = {
      strip: () => stripRef.current,
      go: (i: number) => go(i),
      enter: (i: number) => enterRef.current(i),
      items: () => itemsRef.current.map((it) => (it.kind === "room" ? it.slug : "district")),
      active: () => activeRef.current,
    };
    return () => {
      delete w.__vtHome;
    };
  }, [go]);

  /* ---------------- the headline: a soft split-text change per frame */
  useLayoutEffect(() => {
    const h = titleRef.current;
    const l = lineRef.current;
    if (!h || prefersReducedMotion()) return;
    const g = holoGsap();
    let split: { chars: Element[]; revert: () => void } | null = null;
    try {
      split = new SplitText(h, { type: "chars", charsClass: "vt-home-ch" }) as unknown as { chars: Element[]; revert: () => void };
    } catch {}
    const tl = g.timeline({ onComplete: () => split?.revert() });
    if (split) tl.from(split.chars, { yPercent: 70, autoAlpha: 0, filter: "blur(6px)", duration: 0.6, ease: "power3.out", stagger: 0.018 }, 0);
    else tl.from(h, { y: 12, autoAlpha: 0, duration: 0.5, ease: "power3.out" }, 0);
    if (l) tl.from(l, { y: 10, autoAlpha: 0, duration: 0.5, ease: "power3.out" }, 0.12);
    return () => {
      tl.kill();
      split?.revert();
    };
  }, [cur.key]);

  /* ---------------- skip choice + the one top-bar action */
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the persisted choice once on mount
      setSkip(localStorage.getItem(HOME_SKIP_KEY) === "1");
    } catch {}
    let off = false;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { user?: unknown } | null) => !off && setSignedIn(!!d?.user))
      .catch(() => !off && setSignedIn(false));
    return () => {
      off = true;
    };
  }, []);
  const toggleSkip = () => {
    const next = !skip;
    setSkip(next);
    try {
      if (next) localStorage.setItem(HOME_SKIP_KEY, "1");
      else localStorage.removeItem(HOME_SKIP_KEY);
    } catch {}
  };

  const title = cur.kind === "district" ? "The District" : cur.name;
  const fit = Math.min(1, 13 / Math.max(6, title.length));
  const line = cur.kind === "district" ? (
    <>
      <span className="vt-home-cta">Enter the district</span> <i aria-hidden>▸</i>
    </>
  ) : (
    <>
      {cur.demo ? <span className="vt-home-demo">Demo</span> : null}
      {cur.category} <i aria-hidden>·</i> <span className="vt-home-cta">Visit room &rarr;</span>
    </>
  );

  return (
    <div
      ref={rootRef}
      className={`holo vt-home${leaving ? " is-leaving" : ""}${flatReel ? " is-flat" : " has-strip"}${hasStrip ? " is-on" : ""}`}
      role="region"
      aria-roledescription="carousel"
      aria-label="Vibe Tribe home"
    >
      <div className="vt-home-ui">
        <header className="vt-home-bar" data-home-ui>
          <Link href="/" className="vt-home-logo" aria-label="Vibe Tribe home" {...sfxProps()}>
            <HoloLogo variant="filled" title="" />
          </Link>
          <nav className="vt-home-nav" aria-label="Main">
            <button
              type="button"
              onClick={() => {
                if (activeRef.current !== 0) go(0, 0.6);
                enter(0);
              }}
            >
              District
            </button>
            <Link href="/pricing" {...sfxProps()}>
              Pricing
            </Link>
            <Link href="/docs/agents" {...sfxProps()}>
              For agents
            </Link>
            <Link href="/dashboard" {...sfxProps()}>
              Dashboard
            </Link>
          </nav>
          {signedIn ? (
            <Link href="/dashboard" className="vt-home-act" {...sfxProps()}>
              Open your room
            </Link>
          ) : (
            <Link href="/login" className="vt-home-act" {...sfxProps()}>
              Sign in
            </Link>
          )}
        </header>

        <main className="vt-home-head" aria-live="polite">
          <h1 ref={titleRef} key={`t-${cur.key}`} className="vt-home-title" style={{ ["--fit" as string]: fit.toFixed(3) }}>
            {title}
          </h1>
          <button ref={lineRef} key={`l-${cur.key}`} type="button" className={`vt-home-line${cur.kind === "district" ? " is-district" : ""}`} onClick={() => enter(active)} {...sfxProps()}>
            {line}
          </button>
        </main>

        {flatReel && (
          <ol className="vt-home-reel" aria-label="Rooms">
            {[-2, -1, 0, 1, 2].map((d) => {
              const i = (((active + d) % n) + n) % n;
              const it = items[i];
              return (
                <li key={`${d}-${it.key}`} className={d === 0 ? "is-active" : ""} style={{ ["--d" as string]: d }}>
                  <button type="button" onClick={() => (d === 0 ? enter(i) : go(i))} aria-label={it.kind === "room" ? it.name : "The District"}>
                    {it.kind === "room" ? (
                      // eslint-disable-next-line @next/next/no-img-element -- room art thumbnails are immutable PNGs from /api/art
                      <img src={it.thumb} alt="" loading="lazy" />
                    ) : (
                      <span className="vt-home-reel-district">The District</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ol>
        )}

        <div className="vt-home-pager" data-home-ui>
          <button type="button" className="vt-home-arrow" aria-label="Previous" onClick={() => step(-1)}>
            <svg viewBox="0 0 20 20" aria-hidden>
              <path d="M16 10H4M9 4.5 3.5 10 9 15.5" />
            </svg>
          </button>
          <ol className="vt-home-dots" aria-label="Frames">
            {items.map((it, i) => (
              <li key={it.key}>
                <button
                  type="button"
                  className={i === active ? "is-on" : ""}
                  aria-current={i === active ? "true" : undefined}
                  aria-label={it.kind === "room" ? it.name : "The District"}
                  onClick={() => {
                    holoSound.play("click", { gain: 0.6 });
                    go(i);
                  }}
                />
              </li>
            ))}
          </ol>
          <button type="button" className="vt-home-arrow" aria-label="Next" onClick={() => step(1)}>
            <svg viewBox="0 0 20 20" aria-hidden>
              <path d="M4 10h12M11 4.5l5.5 5.5-5.5 5.5" />
            </svg>
          </button>
        </div>

        <div className="vt-home-foot" data-home-ui>
          <button type="button" className={`vt-home-skip${skip ? " is-on" : ""}`} aria-pressed={skip} onClick={toggleSkip}>
            <i aria-hidden /> Skip intro next time
          </button>
          <SoundToggle ambient />
        </div>
      </div>
    </div>
  );
}

export default HoloHome;

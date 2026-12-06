"use client";
/**
 * #6 GUIDED CITY TOUR. An automatic camera route over the city past the brief's ten brands (?tour=full adds two
 * featured demo brands): Tribe Center intro -> ten stops -> "your room could be next". Each stop is a caption card
 * (name, what they do, why visit) with OPEN ROOM / FOLLOW / NEXT, a progress bar that auto-advances (paused on hover,
 * on any drag of the map, or while a room is open), optional synthesized narration (Web Speech API, off by default,
 * remembered), skippable at any point (End tour / Escape). Flights use the map's camera (expo-eased, with H-2's RGB
 * kinetic pulse on every hop); the card itself plays a scramble + rise on every stop.
 *
 * The camera is driven only through map.camera3 (no per-frame work here); everything is DOM.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LiveRoom } from "@/lib/rooms";
import { holoGsap, scrambleIn } from "@/features/holo/ui/motion";
import { holoSound } from "@/features/holo/ui/sound";
import { prefersReducedMotion } from "@/features/holo/tokens";
import { BRIEF_ORDER, TOUR_WHY } from "../brands";
import type { DiscoverHost } from "./host";
import { FollowButton } from "./FollowButton";

type Stop = { kind: "hub" } | { kind: "brand"; room: LiveRoom; demo: boolean } | { kind: "end" };

const DWELL_S = 9;
const NARRATE_KEY = "vt_tour_narrate";
export const TOUR_SEEN_KEY = "vt_tour_seen";

const isDemo = (r: LiveRoom) => (r as LiveRoom & { isDemo?: boolean }).isDemo ?? false;

function buildStops(rooms: LiveRoom[], full: boolean): Stop[] {
  const by = new Map(rooms.map((r) => [r.slug, r]));
  const brand: Stop[] = [];
  for (const s of BRIEF_ORDER) {
    const r = by.get(s);
    if (r) brand.push({ kind: "brand", room: r, demo: false });
  }
  if (full) {
    const featured = rooms
      .filter(isDemo)
      .sort((a, b) => b.netVotes - a.netVotes || Date.parse(b.placedAt ?? "0") - Date.parse(a.placedAt ?? "0"))
      .slice(0, 2);
    for (const r of featured) brand.push({ kind: "brand", room: r, demo: true });
  }
  // the brief's ten may be missing on a test DB: fill with the best-voted live rooms
  if (brand.length < 4)
    for (const r of [...rooms].sort((a, b) => b.netVotes - a.netVotes)) {
      if (brand.length >= 10) break;
      if (!brand.some((s) => s.kind === "brand" && s.room.slug === r.slug)) brand.push({ kind: "brand", room: r, demo: isDemo(r) });
    }
  return [{ kind: "hub" }, ...brand, { kind: "end" }];
}

/** what the narrator says / the card's "why visit" */
function whyOf(r: LiveRoom): string {
  if (TOUR_WHY[r.slug]) return TOUR_WHY[r.slug];
  const p = r.profile;
  const first = (p.story || "").split(/(?<=[.!?])\s/)[0];
  return (p.audience ? `Made for ${p.audience.replace(/\.$/, "")}. ` : "") + (first || p.tagline);
}

/* ---------------------------------------------------------------- narration */

function canSpeak() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}
function speak(text: string) {
  if (!canSpeak()) return;
  try {
    const s = window.speechSynthesis;
    s.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const voices = s.getVoices();
    u.voice = voices.find((v) => /en-(GB|US)/i.test(v.lang) && /natural|neural|google|samantha|daniel/i.test(v.name)) ?? voices.find((v) => v.lang?.startsWith("en")) ?? null;
    u.rate = 1.03;
    u.pitch = 0.95;
    u.volume = 0.9;
    s.speak(u);
  } catch {}
}
function hush() {
  try {
    if (canSpeak()) window.speechSynthesis.cancel();
  } catch {}
}

/* ---------------------------------------------------------------- component */

export type TourState = { i: number; paused: boolean; suspended: boolean } | null;

export function Tour({ host, nonce, onEnd }: { host: DiscoverHost; nonce: number; onEnd: () => void }) {
  const { map, blocks, rooms, roomView } = host;
  const [st, setSt] = useState<TourState>(null);
  const [narrate, setNarrate] = useState(false);
  const [arrived, setArrived] = useState(false);
  const [hoverPause, setHoverPause] = useState(false);
  const [full, setFull] = useState(false);
  const stops = useMemo(() => buildStops(rooms, full), [rooms, full]);
  const stopsRef = useRef(stops);
  const stRef = useRef(st);
  const cardRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLSpanElement>(null);
  const flightRef = useRef(0);
  const homeRef = useRef<unknown>(null);
  const hostRef = useRef(host);
  useEffect(() => {
    stopsRef.current = stops;
    stRef.current = st;
    hostRef.current = host;
  });

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- persisted preference, read once
      setNarrate(localStorage.getItem(NARRATE_KEY) === "1");
    } catch {}
  }, []);

  /* fly to stop i (camera only) */
  const flyTo = useCallback(
    async (i: number) => {
      const m = map;
      const b = blocks;
      const s = stopsRef.current[i];
      if (!m || !b || !s) return;
      const id = ++flightRef.current;
      setArrived(false);
      const lock = (on: boolean) => m.camera3.setInputLocked?.(on);
      lock(true);
      try {
        if (s.kind === "brand") {
          const inf = b.info(s.room.slug);
          if (inf) {
            const h = Math.max(0, inf.top.y - inf.base.y);
            const phone = window.innerWidth <= 760;
            // phone (portrait): further out so the building and its street read above the caption sheet
            const dist = Math.max(m.cellSize * 7, h * 2.8 + m.cellSize * 4) * (phone ? 1.35 : 1);
            // light the stop, dim the rest (blocks' filter dim; its own framing flight is replaced by ours below)
            b.highlight([s.room.slug]);
            // frame the building beside the caption card, not under it: shift the ground target by the card's size
            // (desktop: card on the right -> building left of centre; phone: card at the bottom -> building higher up).
            // heading stays the visitor's (flights keep it); eye = target + (sin hd, cos hd) * dist on the ground plane.
            const cur = m.camera3.getState() as { heading?: number } | null;
            const hd = ((typeof cur?.heading === "number" ? cur.heading : 0) * Math.PI) / 180;
            const cam = m.camera() as { fov?: number };
            const vh = window.innerHeight;
            const wpp = (2 * dist * Math.tan((((cam.fov ?? 40) * Math.PI) / 180) / 2)) / Math.max(1, vh);
            // desktop: centre the building in the free area left of the card
            const cardLeft = cardRef.current?.getBoundingClientRect().left ?? window.innerWidth - 510;
            const sx = phone ? 0 : Math.max(0, Math.min(300, window.innerWidth / 2 - cardLeft / 2)) * wpp;
            const sy = phone ? Math.min(vh * 0.14, 130) * wpp * 1.3 : 0;
            const x = inf.base.x + Math.cos(hd) * sx + Math.sin(hd) * sy;
            const z = inf.base.z - Math.sin(hd) * sx + Math.cos(hd) * sy;
            await m.camera3.setState({ x, z, dist, tilt: 0.58 }, { ms: 1700 });
          }
        } else if (m.home) {
          b.highlight(null);
          // Tribe Center intro / outro: the measured home framing (brand ring around the plaza)
          m.home();
          await new Promise((r) => setTimeout(r, prefersReducedMotion() ? 0 : 1250));
        } else if (homeRef.current) await m.camera3.setState(homeRef.current, { ms: 1600 });
      } finally {
        if (id === flightRef.current) {
          lock(false);
          setArrived(true);
          // (no hover lift here: C-2's owner card would open next to the caption and duplicate its buttons)
        }
      }
    },
    [map, blocks],
  );

  const goTo = useCallback(
    (i: number) => {
      const n = stopsRef.current.length;
      const j = Math.max(0, Math.min(n - 1, i));
      setSt({ i: j, paused: false, suspended: false });
      void flyTo(j);
    },
    [flyTo],
  );

  const end = useCallback(
    (restoreHome = true) => {
      hush();
      flightRef.current++;
      map?.camera3.setInputLocked?.(false);
      blocks?.highlight(null);
      // back to the measured home framing (the whole brand ring): the natural place to "explore freely" from
      if (restoreHome && !hostRef.current.roomView) {
        if (map?.home) map.home();
        else if (homeRef.current) void map?.camera3.setState(homeRef.current, { ms: 1400 });
      }
      setSt(null);
      try {
        localStorage.setItem(TOUR_SEEN_KEY, "1");
      } catch {}
      onEnd();
    },
    [map, blocks, onEnd],
  );

  /* start on every new nonce */
  const lastNonce = useRef(0);
  useEffect(() => {
    if (!nonce || nonce === lastNonce.current || !map || !blocks) return;
    lastNonce.current = nonce;
    let f = false;
    try {
      f = new URLSearchParams(window.location.search).get("tour") === "full";
    } catch {}
     
    setFull(f);
    stopsRef.current = buildStops(hostRef.current.rooms, f);
    homeRef.current = map.camera3.getState();
    holoSound.play("whoosh");
    goTo(0);
  }, [nonce, map, blocks, goTo]);

  /* a room opened from the card: suspend; when it closes, the card comes back paused */
  useEffect(() => {
    const s = stRef.current;
    if (!s) return;
     
    if (roomView && !s.suspended) setSt({ ...s, suspended: true, paused: true });
    else if (!roomView && s.suspended) setSt({ ...s, suspended: false, paused: true });
  }, [roomView]);

  /* any drag / wheel on the map pauses the autoplay */
  useEffect(() => {
    if (!st || st.paused) return;
    const cv = document.querySelector<HTMLCanvasElement>(".hw-canvas");
    if (!cv) return;
    const pause = () => {
      if (!stRef.current || stRef.current.paused) return;
      flightRef.current++;
      map?.camera3.setInputLocked?.(false);
      setArrived(true);
      setSt({ ...stRef.current, paused: true });
    };
    cv.addEventListener("pointerdown", pause);
    cv.addEventListener("wheel", pause, { passive: true });
    return () => {
      cv.removeEventListener("pointerdown", pause);
      cv.removeEventListener("wheel", pause);
    };
  }, [st, map]);

  /* keys: Esc ends, arrows step */
  useEffect(() => {
    if (!st || st.suspended) return;
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (e.key === "Escape") end();
      else if (e.key === "ArrowRight") goTo(st.i + 1);
      else if (e.key === "ArrowLeft") goTo(st.i - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [st, end, goTo]);

  /* stop text, narration, card entrance */
  const stop = st ? stops[st.i] : null;
  const text = useMemo(() => {
    if (!stop) return null;
    if (stop.kind === "hub")
      return {
        eyebrow: "Tribe Center",
        name: "Welcome to Vibe Tribe",
        meta: "The plaza at the heart of the district",
        what: "Every building here is a real business with a room inside. Rooms grow outward from this plaza, one neighbour at a time.",
        why: "Ten brands from the DollarVibeClub brief live here. Every 10 net votes adds a floor to their building. Let's meet them.",
      };
    if (stop.kind === "end")
      return {
        eyebrow: "End of the tour",
        name: "Your room could be next",
        meta: "$10 membership · admin approved",
        what: "Connect your agent through MCP or an API key, let it build your room, and an admin places it next to the plaza.",
        why: "Follow the brands you liked: you'll get an alert when they go live or post an update.",
      };
    const p = stop.room.profile;
    return {
      eyebrow: `${p.category}${p.country ? ` · ${p.country}` : ""}`,
      name: p.name,
      meta: p.ownerName && p.ownerName !== p.name ? `Run by ${p.ownerName}` : "",
      what: p.tagline,
      why: whyOf(stop.room),
    };
  }, [stop]);

  const brandCount = stops.filter((s) => s.kind === "brand").length;
  const stopNo = st && stop?.kind === "brand" ? stops.slice(0, st.i + 1).filter((s) => s.kind === "brand").length : null;

  useEffect(() => {
    if (!st || st.suspended || !text) return;
    if (narrate) speak(`${text.name}. ${stop?.kind === "brand" ? `${text.what} ` : ""}${text.why}`);
    const el = cardRef.current;
    if (!el || prefersReducedMotion()) return;
    const g = holoGsap();
    g.fromTo(el.querySelectorAll("[data-tour-row]"), { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.5, stagger: 0.05, ease: "expo.out", clearProps: "transform" });
    if (headRef.current) scrambleIn(headRef.current, 0.6);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per stop (and when narration is switched on)
  }, [st?.i, st?.suspended, narrate]);
  useEffect(() => () => hush(), []);

  if (!st || st.suspended || !stop || !text) return null;
  const last = st.i >= stops.length - 1;
  const running = !st.paused && arrived && !hoverPause;
  const dwell = Math.max(DWELL_S, Math.ceil(((text.what + text.why).split(/\s+/).length / 2.6) * (narrate ? 1.15 : 0.8)));
  const brandRoom = stop.kind === "brand" ? stop.room : null;

  return (
    <div
      ref={cardRef}
      className={`holo dsc-tour${stop.kind === "brand" ? " is-brand" : ""}`}
      role="region"
      aria-label="Guided city tour"
      aria-live="polite"
      onPointerEnter={(e) => e.pointerType === "mouse" && setHoverPause(true)}
      onPointerLeave={() => setHoverPause(false)}
    >
      <div className="dsc-tour-card holo-cut holo-cut-tl holo-cut-br holo-hair holo-hair-glow">
        <div className="dsc-tour-top" data-tour-row>
          <span className="holo-label holo-label-sm dsc-teal">
            <i className="holo-live-dot" aria-hidden /> City tour
          </span>
          <span className="holo-num holo-dim dsc-tour-count">
            {stopNo ? `${String(stopNo).padStart(2, "0")} / ${String(brandCount).padStart(2, "0")}` : stop.kind === "hub" ? "START" : "FIN"}
          </span>
          <button type="button" className="dsc-x" onClick={() => end()} aria-label="End the tour">
            End ✕
          </button>
        </div>
        <div className="holo-label holo-label-sm holo-dim" data-tour-row>
          {text.eyebrow}
          {stop.kind === "brand" && stop.demo && <span className="dsc-demo">DEMO</span>}
        </div>
        <h2 className="dsc-tour-name" data-tour-row style={brandRoom?.profile.brand?.primary ? ({ "--dsc-accent": brandRoom.profile.brand.primary } as React.CSSProperties) : undefined}>
          <span ref={headRef} key={st.i}>
            {text.name}
          </span>
        </h2>
        {text.meta && (
          <div className="dsc-tour-meta" data-tour-row>
            {text.meta}
          </div>
        )}
        <div className="dsc-tour-block" data-tour-row>
          <span className="holo-label holo-label-sm dsc-gold">{stop.kind === "brand" ? "What they do" : stop.kind === "hub" ? "Where you are" : "How"}</span>
          <p>{text.what}</p>
        </div>
        <div className="dsc-tour-block" data-tour-row>
          <span className="holo-label holo-label-sm dsc-gold">{stop.kind === "brand" ? "Why visit" : stop.kind === "hub" ? "What's here" : "Stay in the loop"}</span>
          <p>{text.why}</p>
        </div>
        <div className="dsc-tour-actions" data-tour-row>
          {brandRoom && (
            <button
              type="button"
              className="holo-btn holo-btn-primary holo-cut holo-cut-tr dsc-btn"
              onClick={() => {
                hush();
                flightRef.current++;
                map?.camera3.setInputLocked?.(false);
                blocks?.highlight(null);
                hostRef.current.enterRoom(brandRoom.slug);
              }}
            >
              <span>Open room ▸</span>
            </button>
          )}
          {brandRoom && <FollowButton slug={brandRoom.slug} name={brandRoom.profile.name} viewer={host.viewer} compact />}
          {stop.kind === "end" && (
            <a className="holo-btn holo-btn-primary holo-cut holo-cut-tr dsc-btn" href="/pricing">
              <span>Open a room ▸</span>
            </a>
          )}
          <span className="dsc-flex" />
          <button type="button" className="holo-btn holo-cut holo-cut-bl holo-hair dsc-btn dsc-btn-sq" onClick={() => goTo(st.i - 1)} disabled={st.i === 0} aria-label="Previous stop">
            <span>◂</span>
          </button>
          {last ? (
            <button type="button" className="holo-btn holo-cut holo-cut-tr holo-hair dsc-btn" onClick={() => end()}>
              <span>Explore freely</span>
            </button>
          ) : (
            <button type="button" className="holo-btn holo-cut holo-cut-tr holo-hair dsc-btn" onClick={() => goTo(st.i + 1)} autoFocus>
              <span>{st.i === 0 ? "Start ▸" : "Next ▸"}</span>
            </button>
          )}
        </div>
        <div className="dsc-tour-foot" data-tour-row>
          <button
            type="button"
            className={`dsc-chipbtn${st.paused ? "" : " is-on"}`}
            onClick={() => {
              if (st.paused) {
                setSt({ ...st, paused: false });
                if (!arrived) void flyTo(st.i);
              } else setSt({ ...st, paused: true });
            }}
            aria-pressed={!st.paused}
          >
            {st.paused ? "▶ Autoplay" : "❚❚ Pause"}
          </button>
          {canSpeak() && (
            <button
              type="button"
              className={`dsc-chipbtn${narrate ? " is-on" : ""}`}
              aria-pressed={narrate}
              onClick={() => {
                const on = !narrate;
                setNarrate(on);
                if (!on) hush();
                try {
                  localStorage.setItem(NARRATE_KEY, on ? "1" : "0");
                } catch {}
              }}
            >
              {narrate ? "Narration on" : "Narration off"}
            </button>
          )}
          <span className="holo-label holo-label-sm holo-dim dsc-keys">← → · Esc</span>
        </div>
        {!last && (
          <div className="dsc-tour-bar" aria-hidden>
            <i
              key={`${st.i}-${narrate}`}
              style={{ animationDuration: `${dwell}s`, animationPlayState: running ? "running" : "paused" }}
              onAnimationEnd={() => {
                const s = stRef.current;
                if (s && !s.paused) goTo(s.i + 1);
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

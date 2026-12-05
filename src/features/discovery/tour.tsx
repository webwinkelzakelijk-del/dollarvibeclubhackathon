"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useWorld } from "@/extensions/world-context";
import { flyTo, setHighlight, setMuted } from "./actions";
import { IconClose, IconNext, IconPause, IconPlay, IconPrev, IconSound } from "./icons";
import { tourStore, useStore } from "./store";
import { tourCss } from "./css-tour";
import { StyleTag } from "./styles";

/**
 * Guided tour (ScreenOverlay): flies the camera along a matchmaking chain, shows a caption card per
 * stop and reads it aloud with the browser's speechSynthesis. Captions are always visible; mute
 * falls back to a reading-speed timer. Speech is split per sentence (Chrome cuts long utterances).
 */

const VOICE_PREFS = [
  /Google UK English Female/i,
  /Microsoft (Sonia|Libby|Aria|Jenny|Emma|Ava).*(Online|Natural)/i,
  /Samantha/i,
  /(Serena|Karen|Moira|Tessa|Daniel)/i,
  /Microsoft (Hazel|Zira|Susan)/i,
  /Google US English/i,
];

function pickVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis?.getVoices() ?? [];
  if (!voices.length) return null;
  for (const re of VOICE_PREFS) {
    const v = voices.find((x) => re.test(x.name) && /^en/i.test(x.lang));
    if (v) return v;
  }
  return voices.find((v) => /^en-GB/i.test(v.lang)) ?? voices.find((v) => /^en-US/i.test(v.lang)) ?? voices.find((v) => /^en/i.test(v.lang)) ?? null;
}

function sentences(text: string): { text: string; start: number }[] {
  const out: { text: string; start: number }[] = [];
  const re = /[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) if (m[0].trim()) out.push({ text: m[0], start: m.index });
  return out.length ? out : [{ text, start: 0 }];
}

const readingMs = (text: string) => Math.max(4500, (text.split(/\s+/).length / 2.7) * 1000 + 1200);

export function TourOverlay() {
  const tour = useStore(tourStore);
  if (tour.status === "idle" || tour.status === "loading" || !tour.script) return null;
  return <TourCard />;
}

function TourCard() {
  const world = useWorld();
  const tour = useStore(tourStore);
  const script = tour.script!;
  const stop = script.stops[tour.index];
  const room = stop ? world.roomBySlug(stop.slug) : undefined;
  const last = tour.index >= script.stops.length - 1;
  const playing = tour.status === "playing";
  const [charAt, setCharAt] = useState(-1);
  const [runId, setRunId] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const speechOk = typeof window !== "undefined" && "speechSynthesis" in window;

  const go = useCallback(
    (i: number) => {
      tourStore.set((s) => ({ ...s, index: Math.max(0, Math.min(s.script!.stops.length - 1, i)), status: "playing" }));
    },
    [],
  );
  const exit = useCallback(() => {
    clearTimeout(timer.current);
    window.speechSynthesis?.cancel();
    setHighlight(world, "tour", null);
    tourStore.set((s) => ({ ...s, status: "idle", index: 0, speaking: false }));
  }, [world]);

  // camera + highlight per stop
  useEffect(() => {
    if (!room) return;
    setHighlight(world, "tour", [room.slug]);
    const lift = Math.min(window.innerHeight * 0.2, 180);
    flyTo(world, room, { lift, zoom: Math.max(world.camera.get().zoom || 1, 1.05) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room?.slug]);

  // narration
  useEffect(() => {
    clearTimeout(timer.current);
    // reset the caption highlight for the new stop
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCharAt(-1);
    if (!playing || !stop) {
      window.speechSynthesis?.cancel();
      tourStore.set((s) => (s.speaking ? { ...s, speaking: false } : s));
      return;
    }
    const advance = () => {
      if (tourStore.get().status !== "playing") return;
      if (last) tourStore.set((s) => ({ ...s, status: "paused", speaking: false }));
      else go(tour.index + 1);
    };
    let cancelled = false;
    if (tour.muted || !speechOk) {
      timer.current = setTimeout(advance, readingMs(stop.text));
      return () => clearTimeout(timer.current);
    }
    const synth = window.speechSynthesis;
    synth.cancel();
    const parts = sentences(stop.text);
    const voice = pickVoice();
    let k = 0;
    // watchdog: some engines never fire onend
    const watchdog = setTimeout(() => !cancelled && advance(), readingMs(stop.text) * 1.8 + 4000);
    const speakNext = () => {
      if (cancelled) return;
      if (k >= parts.length) {
        tourStore.set((s) => ({ ...s, speaking: false }));
        timer.current = setTimeout(advance, 900);
        return;
      }
      const part = parts[k++];
      const u = new SpeechSynthesisUtterance(part.text.trim());
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang;
      } else u.lang = "en-GB";
      u.rate = 0.97;
      u.pitch = 1;
      u.onstart = () => {
        setCharAt(part.start);
        tourStore.set((s) => (s.speaking ? s : { ...s, speaking: true }));
      };
      u.onboundary = (e) => setCharAt(part.start + e.charIndex);
      u.onend = speakNext;
      u.onerror = (e) => {
        if (cancelled || e.error === "interrupted" || e.error === "canceled") return;
        // e.g. not-allowed (no user gesture yet): fall back to captions-only timing
        tourStore.set((s) => ({ ...s, speaking: false }));
        timer.current = setTimeout(advance, readingMs(stop.text));
      };
      synth.speak(u);
    };
    // voices may load late on first use
    const startDelay = synth.getVoices().length ? 350 : 700;
    timer.current = setTimeout(speakNext, startDelay);
    return () => {
      cancelled = true;
      clearTimeout(watchdog);
      clearTimeout(timer.current);
      synth.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour.index, playing, tour.muted, runId, script]);

  const togglePlay = useCallback(() => {
    const s = tourStore.get();
    if (s.status === "playing") tourStore.set({ ...s, status: "paused" });
    else {
      tourStore.set({ ...s, status: "playing" });
      setRunId((n) => n + 1);
    }
  }, []);

  // keyboard: space pause, arrows, Esc
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.("input,textarea")) return;
      if (e.key === "Escape") exit();
      else if (e.key === "ArrowRight") go(tourStore.get().index + 1);
      else if (e.key === "ArrowLeft") go(tourStore.get().index - 1);
      else if (e.key === " ") {
        e.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [exit, go, togglePlay]);

  // cleanup on unmount
  useEffect(() => () => window.speechSynthesis?.cancel(), []);


  const words = useMemo(() => {
    const out: { w: string; start: number }[] = [];
    const re = /\S+\s*/g;
    let m: RegExpExecArray | null;
    while (stop && (m = re.exec(stop.text))) out.push({ w: m[0], start: m.index });
    return out;
  }, [stop]);
  let activeWord = -1;
  if (charAt >= 0) for (let i = 0; i < words.length && words[i].start <= charAt; i++) activeWord = i;

  if (!stop) return null;
  const p = room?.profile;
  return (
    <>
      <StyleTag id="tour" css={tourCss} />
      <div className="vtd-vignette" />
      {createPortal(
      <div className="vtd vtd-tour" role="region" aria-label="Guided tour" aria-live="polite" data-vt-ui>
        <div className="vtd-tour-card">
          <div className="vtd-progress" aria-hidden>
            {/* restart the bar on each stop / play */}
            <i
              key={`${tour.index}-${runId}-${playing}`}
              style={
                playing && (tour.muted || !speechOk)
                  ? { animation: `vtd-bar ${readingMs(stop.text)}ms linear forwards` }
                  : { transform: `scaleX(${(tour.index + (playing ? 0.5 : 1)) / script.stops.length})`, transition: "transform .6s ease" }
              }
            />
          </div>
          <div className="vtd-tour-head">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {room && <img src={room.artUrl} alt="" />}
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="k">
                {script.title} · stop {tour.index + 1} of {script.stops.length}
                {script.source === "claude" ? " · narrated by Claude" : ""}
              </div>
              <div className="n">{stop.title}</div>
              {p && (
                <div style={{ fontSize: 12.5, opacity: 0.72 }}>
                  {p.category} · {[p.region, p.country].filter(Boolean).join(", ")}
                </div>
              )}
            </div>
            <button type="button" className="vtd-btn sm ghost icon" aria-label="Exit tour" onClick={exit}>
              <IconClose size={16} />
            </button>
          </div>
          <p className="vtd-tour-text">
            {words.map((w, i) => (
              <span key={i} className={i === activeWord ? "w on" : "w"}>
                {w.w}
              </span>
            ))}
          </p>
          <div className="vtd-tour-foot">
            <div className="vtd-dots" role="tablist" aria-label="Tour stops">
              {script.stops.map((s, i) => (
                <button
                  key={s.slug}
                  type="button"
                  role="tab"
                  aria-selected={i === tour.index}
                  aria-label={`Stop ${i + 1}: ${s.title}`}
                  className={`vtd-dot${i === tour.index ? " on" : i < tour.index ? " done" : ""}`}
                  onClick={() => go(i)}
                />
              ))}
            </div>
            <span className={`vtd-wave${tour.speaking && playing ? "" : " off"}`} aria-hidden>
              <i />
              <i />
              <i />
              <i />
            </span>
            <button type="button" className="vtd-btn sm ghost icon" aria-label={tour.muted ? "Unmute narration" : "Mute narration"} aria-pressed={tour.muted} onClick={() => setMuted(!tour.muted)} disabled={!speechOk}>
              <IconSound size={17} muted={tour.muted || !speechOk} />
            </button>
            <button type="button" className="vtd-btn sm ghost icon" aria-label="Previous stop" onClick={() => go(tour.index - 1)} disabled={tour.index === 0}>
              <IconPrev size={15} />
            </button>
            <button type="button" className="vtd-btn sm icon" aria-label={playing ? "Pause tour" : "Play tour"} onClick={togglePlay}>
              {playing ? <IconPause size={15} /> : <IconPlay size={15} />}
            </button>
            {last ? (
              <button
                type="button"
                className="vtd-btn sm primary"
                onClick={() => {
                  const slug = stop.slug;
                  exit();
                  world.openProfile(slug);
                }}
              >
                Meet them
              </button>
            ) : (
              <button type="button" className="vtd-btn sm primary" onClick={() => go(tour.index + 1)}>
                Next <IconNext size={13} />
              </button>
            )}
          </div>
        </div>
      </div>,
      document.body,
      )}
    </>
  );
}

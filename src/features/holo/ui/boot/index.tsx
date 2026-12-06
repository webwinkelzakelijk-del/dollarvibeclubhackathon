"use client";
/**
 * VIBE TRIBE boot screen: a CRT monitor in the brief palette that powers on, PLOTS the real district
 * (C-2's road network + the live room blocks, projected through the 3D map's home camera) while the
 * host's REAL loading progress fills the bar, then waits for Enter / click and pushes through the
 * glass: the plotted 2D map grows into place and match-cuts into the 3D city behind it.
 *
 *   <HoloBoot short={returning} progress={0..1} rooms={rooms} onDone={() => setStage("howto")} />
 *
 * short: no power-on and no prompt; the bar fills fast and it exits on its own (~0.8 s).
 * Rendering: three.js full-screen CRT shader over a low-res 2D canvas; plain CSS fallback on
 * weak devices / no WebGL. Reduced motion: no flicker, roll or power animations.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { BootProps } from "@/components/world/holo/contract";
import type { LiveRoom } from "@/lib/rooms";
import { BootContent, BAR_BLOCKS, loadBootFonts, type BootContentState } from "./content";
import type { Crt } from "./crt";
import { holoGsap } from "../motion";
import { holoSound } from "../sound";
import { SoundToggle } from "../hud";
import { prefersReducedMotion } from "../../tokens";
import { currentSeason } from "../../season/state";

const LOG = [
  { at: 0.04, text: "VT-OS 2.0 SIGNAL LOCK ...... OK" },
  { at: 0.16, text: "TRACING ARTERIALS .......... OK" },
  { at: 0.34, text: "PLOTTING STREETS + COAST ... OK" },
  { at: 0.55, text: "RAISING BRAND BLOCKS ....... OK" },
  { at: 0.74, text: "CONNECTING TRIBE CENTER .... OK" },
  { at: 0.9, text: "DISTRICT ON AIR ............ OK" },
];
/** F-2 seasons: the boot log of the active season (one extra line; none = the normal log) */
const logFor = () =>
  currentSeason() === "christmas" ? [...LOG.slice(0, 5), { at: 0.82, text: "SEASON'S GREETINGS ......... ON" }, LOG[5]] : LOG;
/** the exit zoom: the map is plotted at 1/MATCH_ZOOM and grows exactly onto the 3D home view */
const MATCH_ZOOM = 1.6;

type Rect = { x: number; y: number; w: number; h: number };

function weakDevice() {
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return (n.hardwareConcurrency ?? 8) <= 2 || (n.deviceMemory ?? 8) <= 2 || !!n.connection?.saveData;
}

function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!c.getContext("webgl2");
  } catch {
    return false;
  }
}

const PORTRAIT_MARGIN = 10;

/** Content resolution for this viewport: 360 rows landscape; a 300 px wide portrait screen on phones. */
function contentSize(vw: number, vh: number) {
  if (vw / vh < 1.05) {
    const W = 300;
    const aspect = (vh - 2 * PORTRAIT_MARGIN) / (vw - 2 * PORTRAIT_MARGIN);
    return { W, H: Math.round(Math.max(400, Math.min(660, W * aspect))) };
  }
  const H = 360;
  return { W: Math.max(480, Math.min(720, Math.round((H * vw) / vh / 1.02))), H };
}

function screenRect(vw: number, vh: number, aspect: number): Rect {
  const portrait = vw / vh < 1.05;
  const mx = portrait ? PORTRAIT_MARGIN : Math.max(14, vw * 0.022);
  const my = portrait ? PORTRAIT_MARGIN : Math.max(14, vh * 0.03);
  let w = vw - 2 * mx;
  let h = w / aspect;
  if (h > vh - 2 * my) {
    h = vh - 2 * my;
    w = h * aspect;
  }
  return { x: (vw - w) / 2, y: (vh - h) / 2, w, h };
}

/** toHome: the home stage follows (not the map), so the exit is a clean dissolve instead of the zoom into the plotted city */
type Props = BootProps & { rooms?: LiveRoom[]; toHome?: boolean };

export function HoloBoot({ short, progress, onDone, rooms, toHome }: Props) {
  const toHomeRef = useRef(!!toHome);
  toHomeRef.current = !!toHome;
  const rootRef = useRef<HTMLDivElement>(null);
  const glRef = useRef<HTMLCanvasElement>(null);
  const fallbackRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef(progress);
  const onDoneRef = useRef(onDone);
  const roomsRef = useRef<LiveRoom[]>(rooms ?? []);
  const replotRef = useRef<() => void>(() => {});
  // `short` may flip after mount (the host learns "returning visitor" in an effect): read it live
  const shortRef = useRef(short);
  const goShortRef = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    progressRef.current = progress;
    onDoneRef.current = onDone;
    if (rooms && rooms !== roomsRef.current && rooms.length !== roomsRef.current.length) {
      roomsRef.current = rooms;
      replotRef.current();
    } else if (rooms) roomsRef.current = rooms;
    if (short && !shortRef.current) goShortRef.current();
    shortRef.current = short;
  });
  const startRef = useRef<() => void>(() => {});
  const skipRef = useRef<() => void>(() => {});
  const [ready, setReady] = useState(false);
  const [pct, setPct] = useState(0);
  /** the skip control works once hydrated (a server-rendered button would swallow early clicks) */
  const [live, setLive] = useState(false);

  useEffect(() => {
    const root = rootRef.current!;
    const reduce = prefersReducedMotion();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one flip after hydration (mount-once effect)
    setLive(true);
    const g = holoGsap();
    const touch = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    let vw = window.innerWidth;
    let vh = window.innerHeight;
    const { W, H } = contentSize(vw, vh);
    const content = new BootContent(W, H);
    let crt: Crt | null = null;
    let disposed = false;
    let raf = 0;
    let dirty = true;

    const st = { on: short || reduce ? 1 : 0, off: 0, shown: 0, powered: short || reduce, exiting: false, done: false };
    let pendingPowerOn = 0;
    const state: BootContentState = { progress: 0, log: [], prompt: false, promptOn: true, touch, textAlpha: 1 };
    let rect: Rect = { x: 0, y: 0, w: 1, h: 1 };
    let logIdx = 0;
    const LOGS = logFor();
    let typing = 0; // chars typed of the current last line
    let lastBlocks = 0;
    let chimed = false;
    let lastPct = -1;
    let tubeShown = false; // the GL tube has drawn its first frame

    // ---------- fallback (CSS) path
    const useFallback = weakDevice() || !hasWebGL();
    const fb = fallbackRef.current!;
    const layout = () => {
      vw = window.innerWidth;
      vh = window.innerHeight;
      const r = screenRect(vw, vh, W / H);
      const moved = Math.abs(r.w - rect.w) > 0.5 || Math.abs(r.h - rect.h) > 0.5;
      rect = r;
      if (crt) crt.layout(vw, vh, r);
      if (moved) schedulePlot();
      Object.assign(fb.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
      dirty = true;
    };
    // ---------- the plotted district (built once per viewport, after power-on, off the critical path)
    let plotTimer = 0;
    let plotGen = 0;
    function schedulePlot() {
      if (!crt || disposed) return;
      window.clearTimeout(plotTimer);
      plotTimer = window.setTimeout(() => {
        const gen = ++plotGen;
        const vwN = vw;
        const vhN = vh;
        const r = rect;
        import("./plot")
          .then(async ({ homeProjector, buildPlot }) => {
            const list = roomsRef.current;
            const project = await homeProjector(list, vwN, vhN);
            if (disposed || gen !== plotGen) return null;
            const scale = Math.min(2.5, Math.max(1, (r.w * Math.min(window.devicePixelRatio || 1, 1.5)) / W));
            return buildPlot(list, { vw: vwN, vh: vhN, W, H, rectW: r.w, zoom: MATCH_ZOOM, scale }, project);
          })
          .then((cv) => {
            if (!cv || disposed || gen !== plotGen || !crt) return;
            crt.setPlot(cv);
            dirty = true;
          })
          .catch(() => {});
      }, 60);
    }
    replotRef.current = schedulePlot;

    if (useFallback) {
      content.solid = true;
      content.canvas.className = "holo-boot-fb-canvas";
      fb.prepend(content.canvas);
      fb.style.display = "block";
    }

    // ---------- GL path (three.js is loaded on demand)
    const glReady = useFallback
      ? Promise.resolve()
      : import("./crt").then(({ createCrt }) => {
          if (disposed) return;
          crt = createCrt(glRef.current!, content.canvas, { dprCap: 1.5 });
          if (!crt) {
            content.solid = true;
            content.canvas.className = "holo-boot-fb-canvas";
            fb.prepend(content.canvas);
            fb.style.display = "block";
            return;
          }
          crt.set({ on: st.on, motion: reduce ? 0 : 1 });
          crt.setAir(content.airRect);
          layout();
          schedulePlot();
          // C-6: the tube becomes visible with its first drawn frame (frame loop below); until then the host's
          // server-rendered CSS power-off frame shows, never an empty / black WebGL buffer
        });

    layout();
    window.addEventListener("resize", layout);

    // ---------- power on
    const powerOn = () => {
      if (st.powered) return;
      holoSound.play("thump");
      holoSound.play("whine");
      g.to(st, {
        on: 1,
        duration: 0.85,
        ease: "power2.out",
        onUpdate: () => {
          crt?.set({ on: st.on });
          if (!crt) fb.style.transform = `scale(${Math.min(1, st.on * 3.5)}, ${Math.max(0.004, (st.on - 0.28) / 0.72)})`;
          dirty = true;
        },
        onComplete: () => {
          st.powered = true;
          fb.style.transform = "";
        },
      });
    };

    // ---------- exit: the camera pushes through the CRT glass; the plotted map grows into place and
    // match-cuts into the 3D city behind (the host reveals it at home as soon as onDone fires)
    const exit = (fast = false) => {
      if (st.exiting) return;
      st.exiting = true;
      setReady(false);
      state.prompt = false;
      holoSound.play("whoosh", { gain: 0.8 });
      const done = () => {
        if (st.done) return;
        st.done = true;
        onDoneRef.current();
      };
      if (reduce) {
        g.to(root, { autoAlpha: 0, duration: 0.25, ease: "power1.out", onComplete: done });
        return;
      }
      if (toHomeRef.current) {
        // the home stage is next: no dive into the drawing (that move match-cuts into the 3D map); the tube simply
        // dims out and the home fades up from the same dark screen
        const k0 = shortRef.current || fast ? 0.7 : 1;
        g.to(root, { autoAlpha: 0, duration: 0.5 * k0, ease: "power2.inOut", onComplete: done });
        return;
      }
      const z = { zoom: 1, flat: 0, txt: 1 };
      crt?.set({ plotT: 1.05, blockT: 1.05 });
      const push = () => {
        crt?.set({ zoom: z.zoom, flat: z.flat });
        state.textAlpha = z.txt;
        if (!crt) fb.style.transform = `scale(${z.zoom})`;
        dirty = true;
      };
      const k = shortRef.current || fast ? 0.6 : 1; // returning visitors / skip: same move, faster
      g.timeline({ onUpdate: push })
        .to(z, { txt: 0, duration: 0.3 * k, ease: "power1.out" }, 0)
        .to(z, { zoom: MATCH_ZOOM, duration: 1.1 * k, ease: "power2.inOut" }, 0.05 * k)
        .to(z, { flat: 1, duration: 0.8 * k, ease: "power2.inOut" }, 0.1 * k)
        // the cut: the drawing now sits exactly on the home view; the host unmounts the tube and reveals
        // the real city there (map.reveal({ fromHome: true })), so the lines simply become the city
        .call(done, [], 1.17 * k);
    };
    // switched to short after mount: skip the power-on, and leave on our own at 100%
    goShortRef.current = () => {
      window.clearTimeout(pendingPowerOn);
      g.killTweensOf(st);
      st.on = 1;
      st.powered = true;
      crt?.set({ on: 1 });
      fb.style.transform = "";
      if (state.prompt && !st.exiting) setTimeout(exit, 120);
      dirty = true;
    };
    startRef.current = () => {
      if (!state.prompt) return;
      holoSound.enter(); // C-7: ENTER is the gesture that turns sound on (unless the visitor chose OFF)
      exit();
    };
    // C-6: "Skip intro" / any key: leave at once, whatever the bar says (the home stage does not need the map)
    skipRef.current = () => {
      window.clearTimeout(pendingPowerOn);
      if (!st.powered) {
        g.killTweensOf(st);
        st.on = 1;
        st.powered = true;
        crt?.set({ on: 1 });
        fb.style.transform = "";
      }
      exit(true);
    };

    // ---------- main loop (+ a tiny FPS governor: drop shader resolution if frames are slow)
    let slow = 0;
    let frames = 0;
    let last = performance.now();
    const t0 = last;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const raw = now - last;
      const dt = Math.min(0.05, raw / 1000);
      last = now;
      if (crt && !reduce && ++frames > 20) {
        slow = raw > 24 ? slow + 1 : Math.max(0, slow - 1);
        if (slow > 12) {
          slow = 0;
          crt.lowerResolution();
        }
      }
      const t = (now - t0) / 1000;
      if (st.powered && !st.exiting) {
        const target = Math.min(1, Math.max(0, progressRef.current));
        const rate = shortRef.current ? 1.0 : 0.34; // bar can never outrun the real progress (~3 s when loaded, ~1 s short: slow enough to watch the district plot)
        st.shown = Math.min(target, st.shown + rate * dt);
        state.progress = st.shown;
        // boot log: next line starts once the current one is fully typed and its threshold is reached
        const lastLine = state.log[state.log.length - 1];
        const curFull = logIdx > 0 ? LOGS[logIdx - 1].text : "";
        if ((logIdx === 0 || lastLine.length >= curFull.length) && logIdx < LOGS.length && st.shown >= LOGS[logIdx].at) {
          state.log = [...state.log, ""];
          typing = 0;
          logIdx++;
        }
        if (logIdx > 0) {
          const full = LOGS[logIdx - 1].text;
          const shownLine = state.log[state.log.length - 1];
          if (shownLine.length < full.length) {
            typing += dt * (shortRef.current ? 400 : 170);
            const n = Math.min(full.length, Math.floor(typing));
            if (n !== shownLine.length) state.log = [...state.log.slice(0, -1), full.slice(0, n)];
          }
        }
        crt?.set({ plotT: Math.min(1.05, st.shown * 1.1), blockT: st.shown });
        const blocks = Math.round(st.shown * BAR_BLOCKS);
        if (blocks !== lastBlocks) {
          lastBlocks = blocks;
          holoSound.play(blocks % 3 ? "tick" : "seek", { gain: 0.8 });
        }
        if (st.shown >= 1 && !chimed) {
          chimed = true;
          holoSound.play("chime");
          if (shortRef.current) setTimeout(exit, 120);
          else {
            state.prompt = true;
            setReady(true);
          }
        }
        const p = Math.round(st.shown * 100);
        if (p !== lastPct && (p % 10 === 0 || p === 100)) {
          lastPct = p;
          setPct(p);
        }
      }
      state.promptOn = reduce ? true : Math.floor(t * 1.8) % 2 === 0;
      if (content.draw(state)) {
        crt?.contentChanged();
        dirty = true;
      }
      if (crt && (dirty || !reduce)) {
        crt.render(t);
        if (!tubeShown) {
          tubeShown = true;
          glRef.current!.style.visibility = "visible";
        }
      }
      dirty = false;
    };

    // C-6 (snappier first visit): the fonts load while the tube powers on (the power-on flash hides the fallback
    // face for a moment; the text repaints when they arrive) instead of holding the whole boot for them
    const fontsP = loadBootFonts(900).then(() => {
      if (!disposed) content.refreshFonts();
    });
    glReady.then(() => {
      if (disposed) return;
      raf = requestAnimationFrame(frame);
      if (!shortRef.current && !reduce)
        void Promise.race([fontsP, new Promise((r) => setTimeout(r, 300))]).then(() => {
          if (!disposed) pendingPowerOn = window.setTimeout(powerOn, 30);
        });
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || ["Tab", "Shift", "Control", "Alt", "Meta", "CapsLock"].includes(e.key)) return;
      if (e.key === "Enter" || e.key === " ") e.preventDefault();
      // Enter / Space at the prompt = start; any key before that = skip the intro
      if (state.prompt) startRef.current();
      else skipRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(pendingPowerOn);
      window.clearTimeout(plotTimer);
      g.killTweensOf(st);
      window.removeEventListener("resize", layout);
      window.removeEventListener("keydown", onKey);
      crt?.dispose();
    };
    // mount-once: `short`, progress and onDone are read through refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={rootRef}
      className="holo holo-boot"
      onClick={() => startRef.current()}
      role="dialog"
      aria-modal="true"
      aria-label="Vibe Tribe is loading"
    >
      <canvas ref={glRef} className="holo-boot-gl" aria-hidden />
      <div ref={fallbackRef} className="holo-boot-fb" aria-hidden>
        <span className="holo-boot-fb-scan" />
      </div>
      <p className="holo-sr" aria-live="polite">
        {ready ? "Loaded. Press Enter or click to start." : `Loading ${pct}%`}
      </p>
      {ready && (
        <button type="button" className="holo-sr holo-sr-focusable" autoFocus onClick={() => startRef.current()}>
          Start
        </button>
      )}
      {live && !ready && (
        <button
          type="button"
          className="holo-boot-skip"
          onClick={(e) => {
            e.stopPropagation();
            skipRef.current();
          }}
        >
          Skip intro <span aria-hidden>›</span>
        </button>
      )}
      <div className="holo-boot-sound" onClick={(e) => e.stopPropagation()}>
        <SoundToggle />
      </div>
    </div>
  );
}

export default HoloBoot;

"use client";
/**
 * VIBE TRIBE boot screen: a CRT monitor that powers on, shows a BIOS-style boot screen with a
 * segmented progress bar driven by the host's REAL loading progress, then waits for
 * Enter / click and powers off into the how-to cards.
 *
 *   <HoloBoot short={returning} progress={0..1} onDone={() => setStage("howto")} />
 *
 * short: no power-on and no prompt; the bar fills fast and it exits on its own (~0.8 s).
 * Rendering: three.js full-screen CRT shader over a low-res 2D canvas; plain CSS fallback on
 * weak devices / no WebGL. Reduced motion: no flicker, roll or power animations.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { BootProps } from "@/components/world/holo/contract";
import { BootContent, BAR_BLOCKS, loadBootFonts, type BootContentState } from "./content";
import type { Crt } from "./crt";
import { holoGsap } from "../motion";
import { holoSound } from "../sound";
import { SoundToggle } from "../hud";
import { prefersReducedMotion } from "../../tokens";

const LOG = [
  { at: 0.06, text: "Vibe Tribe BIOS v1.0 .... 640K OK" },
  { at: 0.2, text: "Mounting district map ........... OK" },
  { at: 0.42, text: "Loading brand rooms ............. OK" },
  { at: 0.66, text: "Connecting to Tribe Center ...... OK" },
  { at: 0.88, text: "Calibrating holo grid ........... OK" },
];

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

export function HoloBoot({ short, progress, onDone }: BootProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const glRef = useRef<HTMLCanvasElement>(null);
  const fallbackRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef(progress);
  const onDoneRef = useRef(onDone);
  // `short` may flip after mount (the host learns "returning visitor" in an effect): read it live
  const shortRef = useRef(short);
  const goShortRef = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    progressRef.current = progress;
    onDoneRef.current = onDone;
    if (short && !shortRef.current) goShortRef.current();
    shortRef.current = short;
  });
  const startRef = useRef<() => void>(() => {});
  const [ready, setReady] = useState(false);
  const [pct, setPct] = useState(0);

  useEffect(() => {
    const root = rootRef.current!;
    const reduce = prefersReducedMotion();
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
    const state: BootContentState = { progress: 0, log: [], prompt: false, promptOn: true, touch };
    let logIdx = 0;
    let typing = 0; // chars typed of the current last line
    let lastBlocks = 0;
    let chimed = false;
    let lastPct = -1;

    // ---------- fallback (CSS) path
    const useFallback = weakDevice() || !hasWebGL();
    const fb = fallbackRef.current!;
    const layout = () => {
      vw = window.innerWidth;
      vh = window.innerHeight;
      const r = screenRect(vw, vh, W / H);
      if (crt) crt.layout(vw, vh, r);
      Object.assign(fb.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
      dirty = true;
    };
    if (useFallback) {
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
            content.canvas.className = "holo-boot-fb-canvas";
            fb.prepend(content.canvas);
            fb.style.display = "block";
            return;
          }
          crt.set({ on: st.on, motion: reduce ? 0 : 1 });
          layout();
          glRef.current!.style.visibility = "visible";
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
        duration: 1.15,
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

    // ---------- exit: the camera pushes through the CRT glass into the HOLO navy (1.2 s)
    const exit = () => {
      if (st.exiting) return;
      st.exiting = true;
      setReady(false);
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
      const z = { zoom: 1, flat: 0, tint: 0, grid: 0 };
      const push = () => {
        crt?.set(z);
        if (!crt) {
          fb.style.transform = `scale(${z.zoom})`;
          fb.style.filter = `hue-rotate(${z.tint * 18}deg) brightness(${1 - z.tint * 0.85})`;
        }
        dirty = true;
      };
      const k = shortRef.current ? 0.6 : 1; // returning visitors: same move, faster
      g.timeline({ onUpdate: push, onComplete: done })
        .to(z, { zoom: 7, duration: 1.15 * k, ease: "power3.in" }, 0)
        .to(z, { flat: 1, duration: 0.6 * k, ease: "power2.inOut" }, 0.15 * k)
        .to(z, { tint: 1, duration: 0.6 * k, ease: "power2.inOut" }, 0.42 * k)
        .to(z, { grid: 1, duration: 0.4 * k, ease: "power1.out" }, 0.7 * k)
        .to(root, { autoAlpha: 0, duration: 0.3 * k, ease: "power1.out" }, 0.9 * k);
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
      if (state.prompt) exit();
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
        const rate = shortRef.current ? 2.2 : 0.42; // bar can never outrun the real progress
        st.shown = Math.min(target, st.shown + rate * dt);
        state.progress = st.shown;
        // boot log: next line starts once the current one is fully typed and its threshold is reached
        const lastLine = state.log[state.log.length - 1];
        const curFull = logIdx > 0 ? LOG[logIdx - 1].text : "";
        if ((logIdx === 0 || lastLine.length >= curFull.length) && logIdx < LOG.length && st.shown >= LOG[logIdx].at) {
          state.log = [...state.log, ""];
          typing = 0;
          logIdx++;
        }
        if (logIdx > 0) {
          const full = LOG[logIdx - 1].text;
          const shownLine = state.log[state.log.length - 1];
          if (shownLine.length < full.length) {
            typing += dt * (shortRef.current ? 400 : 90);
            const n = Math.min(full.length, Math.floor(typing));
            if (n !== shownLine.length) state.log = [...state.log.slice(0, -1), full.slice(0, n)];
          }
        }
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
      if (crt && (dirty || !reduce)) crt.render(t);
      dirty = false;
    };

    loadBootFonts().then(() => {
      if (disposed) return;
      content.refreshFonts();
      glReady.then(() => {
        if (disposed) return;
        raf = requestAnimationFrame(frame);
        if (!shortRef.current && !reduce) pendingPowerOn = window.setTimeout(powerOn, 150);
      });
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        startRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(pendingPowerOn);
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
      <div className="holo-boot-sound" onClick={(e) => e.stopPropagation()}>
        <SoundToggle />
      </div>
    </div>
  );
}

export default HoloBoot;

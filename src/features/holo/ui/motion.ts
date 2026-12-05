"use client";
/**
 * GSAP helpers for HOLO entrances. Every entrance goes through here so reduced motion is
 * respected in one place.
 *
 *   const ref = useRef<HTMLDivElement>(null);
 *   useHoloEntrance(ref);                 // animates [data-holo-in] children, staggered
 *   <h2 data-holo-split>How to use</h2>   // SplitText line+char reveal
 *   <span data-holo-scramble>READY</span> // scramble-in text (own implementation)
 *
 * data-holo-in values: "" | "up" (default) | "down" | "left" | "right" | "fade" | "scale" | "clip"
 */
import { useLayoutEffect, useEffect, type RefObject } from "react";
import gsap from "gsap";
import { SplitText } from "gsap/SplitText";
import { HOLO_MOTION, prefersReducedMotion } from "../tokens";

let registered = false;
export function holoGsap() {
  if (!registered && typeof window !== "undefined") {
    gsap.registerPlugin(SplitText);
    registered = true;
  }
  return gsap;
}

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const FROM: Record<string, gsap.TweenVars> = {
  up: { y: 14, autoAlpha: 0 },
  down: { y: -14, autoAlpha: 0 },
  left: { x: -18, autoAlpha: 0 },
  right: { x: 18, autoAlpha: 0 },
  fade: { autoAlpha: 0 },
  scale: { scale: 0.94, autoAlpha: 0 },
  clip: { clipPath: "inset(0 100% 0 0)", autoAlpha: 0 },
};

const REST: Record<string, gsap.TweenValue> = { x: 0, y: 0, scale: 1, autoAlpha: 1, clipPath: "inset(0 0% 0 0)" };
function toOf(from: gsap.TweenVars): gsap.TweenVars {
  const to: gsap.TweenVars = {};
  for (const k of Object.keys(from)) if (k in REST) to[k] = REST[k];
  return to;
}

export type EntranceOptions = {
  delay?: number;
  stagger?: number;
  duration?: number;
  /** Re-run when these change (e.g. `open`). */
  deps?: unknown[];
  /** Skip entirely (e.g. while closed). */
  enabled?: boolean;
};

/** Build (but do not await) the entrance timeline for a container. Returns null on reduced motion. */
export function holoEntrance(root: Element, opts: EntranceOptions = {}): gsap.core.Timeline | null {
  const g = holoGsap();
  const items = Array.from(root.querySelectorAll<HTMLElement>("[data-holo-in]"));
  if (root instanceof HTMLElement && root.hasAttribute("data-holo-in")) items.unshift(root);
  const splits = Array.from(root.querySelectorAll<HTMLElement>("[data-holo-split]"));
  const scrambles = Array.from(root.querySelectorAll<HTMLElement>("[data-holo-scramble]"));
  if (prefersReducedMotion()) {
    g.set(items, { autoAlpha: 1, clearProps: "transform,clipPath" });
    return null;
  }
  const tl = g.timeline({ delay: opts.delay ?? 0, defaults: { ease: HOLO_MOTION.ease, duration: opts.duration ?? HOLO_MOTION.dur } });
  items.forEach((el, i) => {
    const kind = el.getAttribute("data-holo-in") || "up";
    // CSS transitions on the same properties would fight the tween (and, after a StrictMode
    // re-run, make GSAP capture a half-transitioned value as the end state): pause them.
    // Explicit end values (fromTo) so a half-finished state is never captured as the target.
    g.set(el, { transition: "none" });
    const from = FROM[kind] ?? FROM.up;
    tl.fromTo(el, from, { ...toOf(from), clearProps: "transform,clipPath,transition,opacity,visibility" }, i * (opts.stagger ?? HOLO_MOTION.stagger));
  });
  splits.forEach((el) => {
    const split = SplitText.create(el, { type: "lines,chars", mask: "lines" });
    tl.from(split.chars, { yPercent: 110, duration: HOLO_MOTION.durSlow, stagger: HOLO_MOTION.staggerChars, onComplete: () => split.revert() }, 0.05);
  });
  scrambles.forEach((el, i) => tl.add(scrambleIn(el), 0.15 + i * 0.08));
  return tl;
}

/** Run holoEntrance on mount (and when deps change); cleans up on unmount. */
export function useHoloEntrance(ref: RefObject<Element | null>, opts: EntranceOptions = {}) {
  const { enabled = true, deps = [] } = opts;
  useIsoLayoutEffect(() => {
    const root = ref.current;
    if (!root || !enabled) return;
    const ctx = gsap.context(() => {
      holoEntrance(root, opts);
    }, root);
    return () => ctx.revert();
  }, [enabled, ...deps]);
}

const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%/<>_";

/** Scramble text into place (decode effect). Returns a tween for timelines. */
export function scrambleIn(el: HTMLElement, duration = 0.7): gsap.core.Tween {
  const final = el.dataset.holoText ?? el.textContent ?? "";
  el.dataset.holoText = final;
  const state = { p: 0 };
  return holoGsap().to(state, {
    p: 1,
    duration,
    ease: "none",
    onUpdate() {
      const n = Math.floor(state.p * final.length);
      let s = final.slice(0, n);
      for (let i = n; i < final.length; i++) s += final[i] === " " ? " " : GLYPHS[(Math.random() * GLYPHS.length) | 0];
      el.textContent = s;
    },
    onComplete() {
      el.textContent = final;
    },
  });
}

/** Typewriter: reveals `text` into el one char at a time. */
export function typeIn(el: HTMLElement, text: string, cps = 28): gsap.core.Tween {
  const state = { n: 0 };
  el.textContent = "";
  return holoGsap().to(state, {
    n: text.length,
    duration: text.length / cps,
    ease: "none",
    onUpdate() {
      el.textContent = text.slice(0, Math.round(state.n));
    },
  });
}

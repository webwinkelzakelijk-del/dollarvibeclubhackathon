"use client";
/**
 * "How to use the map": three numbered cards (Scroll / Drag / Click) with animated pixel icons
 * and an "Enter the map" button. Full-screen over the (already rendering) map.
 *   <HoloHowTo onEnter={() => map.reveal()} />
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};
import { Button, Card } from "./primitives";
import { holoGsap, useHoloEntrance } from "./motion";
import { holoSound } from "./sound";
import { HOLO_MOTION, prefersReducedMotion } from "../tokens";
import type { HowToProps } from "@/components/world/holo/contract";

const STEPS = [
  { key: "scroll", title: "Scroll", touch: "Pinch", body: "Zoom in and out of the district", touchBody: "Zoom in and out of the district" },
  { key: "drag", title: "Drag", touch: "Drag", body: "Move around the map", touchBody: "Move around the map" },
  { key: "click", title: "Click", touch: "Tap", body: "Open a room and meet its owner", touchBody: "Open a room and meet its owner" },
] as const;

export function HoloHowTo({ onEnter, onTour }: HowToProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [leaving, setLeaving] = useState(false);
  const touch = useSyncExternalStore(
    noopSubscribe,
    () => window.matchMedia?.("(pointer: coarse)").matches ?? false,
    () => false,
  );
  useHoloEntrance(ref, { delay: 0.05, stagger: 0.09 });

  const enter = (then: () => void = onEnter) => {
    if (leaving) return;
    setLeaving(true);
    holoSound.enter(); // C-7: ENTER turns sound on unless the visitor chose OFF
    holoSound.play("whoosh");
    const el = ref.current;
    if (!el || prefersReducedMotion()) return then();
    holoGsap()
      .timeline({ onComplete: then })
      .to(el.querySelectorAll("[data-holo-in]"), { autoAlpha: 0, y: -16, duration: 0.45, stagger: 0.04, ease: "power2.in" })
      .to(el, { autoAlpha: 0, duration: 0.5, ease: HOLO_MOTION.easeSoft }, "-=0.2");
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        enter();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div ref={ref} className="holo holo-howto" role="dialog" aria-modal="true" aria-labelledby="holo-howto-title" data-holo-in="fade">
      <h1 id="holo-howto-title" className="holo-h holo-howto-title" data-holo-split>
        How to use
        <br />
        the map
      </h1>
      <div className="holo-howto-cards">
        {STEPS.map((s, i) => (
          <Card key={s.key} index={i + 1} cut={i === 0 ? "tl" : i === 2 ? "br" : ""} className="holo-howto-card" data-holo-in="up">
            <div className="holo-howto-icon" aria-hidden>
              <HowIcon kind={s.key} />
            </div>
            <div className="holo-howto-text">
              <div className="holo-howto-step">{touch ? s.touch : s.title}</div>
              <div className="holo-howto-body">{touch ? s.touchBody : s.body}</div>
            </div>
          </Card>
        ))}
      </div>
      <div data-holo-in="up" className="holo-howto-ctas">
        <Button variant="primary" size="lg" cut="tr bl" glyph onClick={() => enter()} className="holo-howto-enter" autoFocus>
          Enter the map
        </Button>
        {onTour && (
          // F-3: first visit "Start here": a guided camera tour past the brief's ten brands
          <Button variant="line" size="lg" cut="tl br" onClick={() => enter(onTour)} className="holo-howto-tour">
            Take the tour <span className="holo-howto-tour-tag">Start here</span>
          </Button>
        )}
      </div>
    </div>
  );
}

/** Animated pointer icons (pure SVG + CSS keyframes). */
function HowIcon({ kind }: { kind: "scroll" | "drag" | "click" }) {
  const arrow = "M0 0 L0 15 L4 11.5 L7 18 L9.4 17 L6.5 10.6 L11.5 10.6 Z";
  return (
    <svg viewBox="0 0 48 48" width="46" height="46" className={`holo-howicon is-${kind}`}>
      {kind === "scroll" && (
        <>
          <g className="holo-howicon-zoom" fill="none" stroke="currentColor" strokeWidth="1.4">
            <circle cx="15" cy="14" r="6" />
            <path d="M12 14h6M15 11v6" />
          </g>
          <path className="holo-howicon-up" d="M24 9l2.5 3h-5z" fill="currentColor" />
          <path className="holo-howicon-down" d="M24 24l2.5-3h-5z" fill="currentColor" />
          <path d={arrow} transform="translate(24 22)" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        </>
      )}
      {kind === "drag" && (
        <g className="holo-howicon-drag">
          <circle cx="16" cy="16" r="5" fill="currentColor" />
          <path d="M13 26h6M16 23v6" stroke="currentColor" strokeWidth="1.4" />
          <path d={arrow} transform="translate(22 18)" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        </g>
      )}
      {kind === "click" && (
        <>
          <circle className="holo-howicon-ripple" cx="17" cy="17" r="6" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="17" cy="17" r="4" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path className="holo-howicon-press" d={arrow} transform="translate(20 20)" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

export default HoloHowTo;

"use client";
/**
 * D-1 — the HUD time controls: DAY / NIGHT / AUTO (the visitor's clock) on the right edge, and a small 24 h
 * scrubber under the minimap (portalled into the HUD's bottom-left stack) that drags the terminator sweep through
 * the day. Mono HOLO labels, chamfered glass. Hidden in a room view by the host's `.is-room` class. Reads the
 * handle through useSyncExternalStore: React renders only on a change, never per frame.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { DayMode, DayNightHandle, DayNightSnapshot } from "./index";
import "./daynight.css";

const MODES: { m: DayMode; label: string; icon: string }[] = [
  { m: "day", label: "Day", icon: "M12 5.5V3m0 18v-2.5M5.5 12H3m18 0h-2.5M7.4 7.4 5.6 5.6m12.8 12.8-1.8-1.8m0-9.2 1.8-1.8M5.6 18.4l1.8-1.8M12 8.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z" },
  { m: "night", label: "Night", icon: "M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5Z" },
  { m: "auto", label: "Auto", icon: "M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16Zm0 3.5V12l3 2" },
];

const EMPTY: DayNightSnapshot = { mode: "auto", cycle: false, scrubbed: false, hour: 0, label: "--:--", night: 1 };
const noop = () => () => {};

/** the scrubber's home: right under the minimap in the HUD's bottom-left stack (created once, removed on unmount) */
function useScrubHost(enabled: boolean) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let el: HTMLDivElement | null = null;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const place = () => {
      const stack = document.querySelector(".holo-hud-bl-stack");
      const mini = stack?.querySelector(".holo-minimap");
      if (!stack) {
        if (tries++ < 40) timer = setTimeout(place, 250);
        return;
      }
      el = document.createElement("div");
      el.className = "dn-scrub-host";
      if (mini && mini.parentElement === stack) mini.after(el);
      else stack.prepend(el);
      setHost(el);
    };
    place();
    return () => {
      if (timer) clearTimeout(timer);
      el?.remove();
      setHost(null);
    };
  }, [enabled]);
  return host;
}

export function DayNightToggle({ dn, className }: { dn: DayNightHandle | null; className?: string }) {
  const s = useSyncExternalStore(dn ? dn.subscribe : noop, dn ? dn.snapshot : () => EMPTY, () => EMPTY);
  const host = useScrubHost(!!dn);
  if (!dn) return null;
  const following = s.mode === "auto" && !s.scrubbed && !s.cycle;
  return (
    <>
      <div
        className={`dn-toggle holo-cut holo-cut-tl holo-cut-br${className ? ` ${className}` : ""}`}
        role="group"
        aria-label="Time of day"
        data-mode={s.mode}
        data-look={s.night >= 0.5 ? "night" : "day"}
      >
        <span className="dn-clock holo-num" aria-live="polite" title="City time">
          {s.label}
        </span>
        {MODES.map(({ m, label, icon }) => {
          const on = m === "auto" ? following : s.mode === m && !s.cycle;
          return (
            <button key={m} type="button" className={`dn-btn${on ? " is-on" : ""}`} aria-pressed={on} title={m === "auto" ? "Auto: your local time" : label} onClick={() => dn.setMode(m)}>
              <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden>
                <path d={icon} />
              </svg>
              <span className="dn-label">{label}</span>
            </button>
          );
        })}
      </div>
      {host &&
        createPortal(
          <div className="dn-scrub holo-cut holo-cut-br" data-look={s.night >= 0.5 ? "night" : "day"}>
            <div className="dn-scrub-row">
              <span className="dn-scrub-k">Time</span>
              <span className="dn-scrub-v holo-num">{s.label}</span>
            </div>
            <input
              className="dn-scrub-range"
              type="range"
              min={0}
              max={24}
              step={0.25}
              value={Math.round(s.hour * 4) / 4}
              aria-label="Scrub the time of day"
              onChange={(e) => dn.setHour(parseFloat(e.currentTarget.value), { instant: true })}
            />
            <div className="dn-scrub-ticks" aria-hidden>
              <span>00</span>
              <span>06</span>
              <span>12</span>
              <span>18</span>
              <span>24</span>
            </div>
          </div>,
          host,
        )}
    </>
  );
}

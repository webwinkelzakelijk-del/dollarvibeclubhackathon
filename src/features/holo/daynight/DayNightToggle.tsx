"use client";
/**
 * C-10 — the HUD time switch: DAY / DUSK / NIGHT / AUTO (+ the slow cycle). Mono HOLO labels, chamfered glass chip,
 * right edge, vertically centred (the districts list owns the left edge). Hidden in a room view by the host's
 * `.is-room` class. Reads the day/night handle through useSyncExternalStore: React renders only on a mode change
 * (and a quarter-hourly label tick while cycling), never per frame.
 */
import { useSyncExternalStore } from "react";
import type { DayMode, DayNightHandle, DayNightSnapshot } from "./index";
import "./daynight.css";

const MODES: { m: DayMode; label: string; icon: string }[] = [
  { m: "day", label: "Day", icon: "M12 5.5V3m0 18v-2.5M5.5 12H3m18 0h-2.5M7.4 7.4 5.6 5.6m12.8 12.8-1.8-1.8m0-9.2 1.8-1.8M5.6 18.4l1.8-1.8M12 8.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z" },
  { m: "dusk", label: "Dusk", icon: "M3 17h18M6 21h12M12 9.5a5 5 0 0 1 5 5H7a5 5 0 0 1 5-5ZM12 3v3m-6.4 1.6 1.8 1.8m11-1.8-1.8 1.8" },
  { m: "night", label: "Night", icon: "M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5Z" },
  { m: "auto", label: "Auto", icon: "M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16Zm0 3.5V12l3 2" },
];

const EMPTY: DayNightSnapshot = { mode: "auto", cycle: false, hour: 0, label: "--:--" };
const noop = () => () => {};

export function DayNightToggle({ dn, className }: { dn: DayNightHandle | null; className?: string }) {
  const s = useSyncExternalStore(dn ? dn.subscribe : noop, dn ? dn.snapshot : () => EMPTY, () => EMPTY);
  if (!dn) return null;
  return (
    <div className={`dn-toggle holo-cut holo-cut-tl holo-cut-br${className ? ` ${className}` : ""}`} role="group" aria-label="Time of day" data-mode={s.mode} data-cycle={s.cycle || undefined}>
      <span className="dn-clock holo-num" aria-live="polite" title="City time">
        {s.label}
      </span>
      {MODES.map(({ m, label, icon }) => {
        const on = s.mode === m && !s.cycle;
        return (
          <button key={m} type="button" className={`dn-btn${on ? " is-on" : ""}`} aria-pressed={on} title={m === "auto" ? "Auto: your local time" : label} onClick={() => dn.setMode(m)}>
            <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden>
              <path d={icon} />
            </svg>
            <span className="dn-label">{label}</span>
          </button>
        );
      })}
      <button type="button" className={`dn-btn dn-cycle${s.cycle ? " is-on" : ""}`} aria-pressed={s.cycle} title="Cycle: a whole day in 90 seconds" onClick={() => dn.setCycle(!s.cycle)}>
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden>
          <path d="M20 12a8 8 0 0 1-14.3 4.9M4 12a8 8 0 0 1 14.3-4.9M18.5 3v4.2h-4.2M5.5 21v-4.2h4.2" />
        </svg>
        <span className="dn-label">Cycle</span>
      </button>
    </div>
  );
}

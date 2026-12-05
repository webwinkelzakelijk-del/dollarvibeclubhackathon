"use client";
/**
 * H-5 stand-ins for H-1's boot screen, how-to cards and HUD (replaced in ./lanes-ui.ts when H-1's land).
 * Deliberately plain: tokens + holo.css utilities only.
 */
import { useEffect } from "react";
import { HoloLogo } from "@/features/holo/ui/logo";
import { holoTag } from "@/features/holo/tokens";
import type { BootProps, HowToProps, HudProps } from "./contract";

export function StandinBoot({ short, progress, onDone }: BootProps) {
  useEffect(() => {
    if (progress < 1) return;
    const t = window.setTimeout(onDone, short ? 250 : 700);
    return () => clearTimeout(t);
  }, [progress, short, onDone]);
  const pct = Math.round(progress * 100);
  return (
    <div className="hw-boot holo" role="status" aria-live="polite">
      <HoloLogo className="hw-boot-logo" />
      <div className="hw-boot-bar" aria-hidden>
        <i style={{ transform: `scaleX(${progress})` }} />
      </div>
      <p className="holo-label">{pct >= 100 ? "100% loaded / ready to explore" : `${pct}% loading`}</p>
      {pct >= 100 && (
        <button type="button" className="holo-btn holo-cut holo-cut-br" onClick={onDone}>
          Press Enter
        </button>
      )}
    </div>
  );
}

const CARDS = [
  ["Scroll", "Zoom in and out of the district"],
  ["Drag", "Move around the map"],
  ["Click", "Open a brand's room"],
] as const;

export function StandinHowTo({ onEnter }: HowToProps) {
  return (
    <div className="hw-howto holo" role="dialog" aria-label="How to use the map">
      <p className="holo-label">How to use the map</p>
      <div className="hw-howto-cards">
        {CARDS.map(([h, t], i) => (
          <div key={h} className="hw-card holo-glass holo-cut holo-cut-tr">
            <span className="holo-num">{holoTag(i + 1)}</span>
            <strong>{h}</strong>
            <span className="holo-dim">{t}</span>
          </div>
        ))}
      </div>
      <button type="button" className="holo-btn holo-cut holo-cut-br" onClick={onEnter} autoFocus>
        Enter the map
      </button>
    </div>
  );
}

export function StandinHud({ rooms, camera, soundOn, onSound, onZoom, onHome, onOpenRoom, inRoom }: HudProps) {
  const km = camera ? (camera.metresPerPx * 120) / 1000 : 0;
  return (
    <div className="hw-hud holo" aria-label="Map controls">
      <span className="hw-hud-logo" aria-label="Vibe Tribe">
        <HoloLogo />
      </span>
      <nav className="hw-hud-nav holo-label">
        <a href="/pricing">Pricing</a>
        <a href="/dashboard">Dashboard</a>
        <a href="/login">Sign in</a>
      </nav>
      {!inRoom && (
        <ul className="hw-hud-list holo-glass holo-cut holo-cut-tr" aria-label="Rooms">
          {rooms.slice(0, 12).map((r, i) => (
            <li key={r.slug}>
              <button type="button" onClick={() => onOpenRoom(r.slug)}>
                <span className="holo-num">{holoTag(i + 1)}</span> {r.profile.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="hw-hud-scale holo-label">
        <span>×{(camera?.zoom ?? 1).toFixed(1)}</span>
        <i style={{ width: 120 }} />
        <span>{km >= 1 ? `${km.toFixed(1)} km` : `${Math.round(km * 1000)} m`}</span>
      </div>
      <div className="hw-hud-tools">
        <button type="button" className="holo-chip" onClick={() => onZoom(1)} aria-label="Zoom in">
          +
        </button>
        <button type="button" className="holo-chip" onClick={() => onZoom(-1)} aria-label="Zoom out">
          −
        </button>
        <button type="button" className="holo-chip" onClick={onHome} aria-label="Recentre map">
          ◎
        </button>
        <button type="button" className="holo-chip" onClick={() => onSound(!soundOn)} aria-pressed={soundOn} aria-label="Sound">
          {soundOn ? "SND ON" : "SND OFF"}
        </button>
      </div>
    </div>
  );
}

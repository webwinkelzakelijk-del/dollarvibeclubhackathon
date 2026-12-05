"use client";
/**
 * DOM layer for the brand blocks: the hover label chip, the room-view HUD (room name, MAINFRAME label,
 * "Back to map") and the "New neighbor moved in" toast. Positions are written straight to element
 * styles from a rAF loop that only runs while something is shown, so the camera never goes through React.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { holoTag } from "@/features/holo/tokens";
import { holoSound } from "@/features/holo/ui/sound";
import type { BlocksHandle } from "./types";
import { HUB_ID } from "./layout";
import { CityOverlay } from "./CityOverlay";

type Ext = BlocksHandle;

export type NeighborToast = { id: number; name: string; category: string; slug: string };

type Props = {
  blocks: Ext | null;
  hovered: string | null;
  focused: string | null;
  onBack: () => void;
  onOpenProfile: (slug: string) => void;
  toasts?: NeighborToast[];
  onToastClick?: (slug: string) => void;
  /** render the mainframe DOM button here (the world host renders its own; the dev harness sets this) */
  mainframeButton?: boolean;
  /** C-2: the owner card's "Open room" (the host's enterRoom); default: blocks.focus(slug) */
  onOpenRoom?: (slug: string) => void;
  /** H-1's Tooltip, when available: renders the chip contents (name + category) */
  Tooltip?: (p: { title: string; sub: string; gold?: boolean }) => ReactNode;
};

const chipStyle: CSSProperties = {
  position: "fixed",
  left: 0,
  top: 0,
  pointerEvents: "none",
  zIndex: 40,
  willChange: "transform",
  transition: "opacity .25s",
};

export function BlocksOverlay({ blocks, hovered, focused, onBack, onOpenProfile, onOpenRoom, toasts = [], onToastClick, Tooltip, mainframeButton = false }: Props) {
  const chip = useRef<HTMLDivElement>(null);
  const mf = useRef<HTMLButtonElement>(null);
  const art = useRef<HTMLDivElement>(null);
  const mfGlow = useRef<HTMLDivElement>(null);
  const [panelArt, setPanelArt] = useState<{ slug: string; url: string; name: string; mf: { x: number; y: number; w: number; h: number } } | null>(null);
  const hoverInfo = blocks && hovered ? blocks.info(hovered) : null;
  const focusInfo = blocks && focused ? blocks.info(focused) : null;

  useEffect(() => {
    if (!blocks || (!hovered && !focused)) return;
    let raf = 0;
    const tick = () => {
      if (hovered && chip.current) {
        const a = blocks.labelAnchor(hovered);
        if (a) {
          chip.current.style.opacity = "1";
          chip.current.style.transform = `translate3d(${Math.round(a.x)}px, ${Math.round(a.y) - 14}px, 0) translate(-50%, -100%)`;
        } else chip.current.style.opacity = "0";
      }
      if (focused) {
        const p = blocks.roomPanel();
        if (p && (!panelArt || panelArt.slug !== focused)) setPanelArt({ slug: focused, url: p.artUrl, name: p.name, mf: p.mainframe });
        if (art.current) {
          if (p) {
            const r = p.rect;
            art.current.style.opacity = "1";
            art.current.style.transform = `translate3d(${Math.round(r.x)}px, ${Math.round(r.y)}px, 0)`;
            art.current.style.width = `${Math.round(r.width)}px`;
            art.current.style.height = `${Math.round(r.height)}px`;
            art.current.style.clipPath = `inset(${((1 - p.reveal) * 100).toFixed(2)}% 0 0 0)`;
            if (mfGlow.current) mfGlow.current.dataset.hover = p.mainframeHover ? "1" : "0";
          } else art.current.style.opacity = "0";
        }
      }
      if (focused && mf.current) {
        const a = blocks.mainframeAnchor();
        if (a) {
          mf.current.style.opacity = "1";
          mf.current.style.transform = `translate3d(${Math.round(a.x + a.width / 2)}px, ${Math.round(a.y + a.height) + 10}px, 0) translate(-50%, 0)`;
        } else mf.current.style.opacity = "0";
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [blocks, hovered, focused, panelArt]);

  // Esc = back to map
  useEffect(() => {
    if (!focused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focused, onBack]);

  return (
    <>
      {/* C-2: owner hover card, ring cursor, brand search, vignette (the old name chip only for the hub) */}
      <CityOverlay blocks={blocks} hovered={hovered} focused={focused} onOpenRoom={onOpenRoom} />
      {hoverInfo && hoverInfo.slug === HUB_ID && !focused && (
        <div ref={chip} style={{ ...chipStyle, opacity: 0 }} data-testid="holo-hub-label">
          {Tooltip ? (
            Tooltip({ title: hoverInfo.name, sub: hoverInfo.category, gold: hoverInfo.gold })
          ) : (
            <div
              className="holo-cut holo-cut-br holo-cut-sm holo-hair holo-solid"
              style={{ padding: "8px 12px 9px", minWidth: 120, display: "grid", gap: 4, ["--holo-hair-color" as string]: hoverInfo.gold ? "var(--holo-gold)" : "var(--holo-line-strong)" }}
            >
              <span className="holo-label holo-ice" style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 11 }}>
                <span className={`holo-sq ${hoverInfo.gold ? "holo-gold" : ""}`} style={hoverInfo.gold ? undefined : { color: "var(--holo-glow-2)" }} />
                {hoverInfo.name}
              </span>
              <span className="holo-label holo-label-sm holo-dim" style={{ display: "flex", justifyContent: "space-between", gap: 14 }}>
                <span>{hoverInfo.slug === HUB_ID ? "Vibe Tribe hub" : hoverInfo.category}</span>
                {hoverInfo.slug !== HUB_ID && <span className="holo-num">FL {holoTag(hoverInfo.floors, 2)}</span>}
              </span>
            </div>
          )}
        </div>
      )}

      {focusInfo && panelArt && panelArt.slug === focusInfo.slug && (
        <div ref={art} className="holo-room-art" style={{ position: "fixed", left: 0, top: 0, opacity: 0, zIndex: 30, pointerEvents: "none", willChange: "transform, clip-path" }} data-testid="holo-room-art">
          {/* eslint-disable-next-line @next/next/no-img-element -- room art is always an <img> (contract), immutable-cached */}
          <img src={panelArt.url} alt={`${panelArt.name} room`} draggable={false} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain" }} />
          <div style={{ position: "absolute", inset: 0, background: "repeating-linear-gradient(0deg, rgba(95,182,255,0.07) 0 1px, transparent 1px 3px)", mixBlendMode: "screen" }} />
          <div
            ref={mfGlow}
            className="holo-mf-glow"
            style={{
              position: "absolute",
              left: `${((panelArt.mf.x - 6) / 512) * 100}%`,
              top: `${((panelArt.mf.y - 6) / 512) * 100}%`,
              width: `${((panelArt.mf.w + 12) / 512) * 100}%`,
              height: `${((panelArt.mf.h + 12) / 512) * 100}%`,
            }}
          />
          <style>{`
            .holo-mf-glow { box-shadow: 0 0 0 1px rgba(114,198,189,.9), 0 0 14px rgba(114,198,189,.45); animation: holoMfPulse 1.8s ease-in-out infinite; }
            .holo-mf-glow::before { content: ""; position: absolute; left: 22%; right: 22%; bottom: 100%; height: 60vh; max-height: 220%; background: linear-gradient(to top, rgba(114,198,189,.32), rgba(114,198,189,0)); }
            .holo-mf-glow[data-hover="1"] { box-shadow: 0 0 0 2px #72C6BD, 0 0 22px rgba(114,198,189,.7); }
            @keyframes holoMfPulse { 50% { opacity: .55; } }
            @media (prefers-reduced-motion: reduce) { .holo-mf-glow { animation: none; } }
          `}</style>
        </div>
      )}

      {focusInfo && (
        <>
          {mainframeButton && <button
            ref={mf}
            aria-label={`Meet the owner of ${focusInfo.name}`}
            type="button"
            onClick={() => {
              holoSound.play("open");
              onOpenProfile(focusInfo.slug);
            }}
            data-testid="holo-mainframe"
            className="holo-btn holo-btn-sm holo-btn-glass holo-cut holo-cut-tl holo-cut-sm holo-hair"
            style={{ ...chipStyle, pointerEvents: "auto", opacity: 0, ["--holo-hair-color" as string]: "var(--holo-glow-2)" }}
          >
            <span className="holo-sq" style={{ color: "var(--holo-teal)" }} /> Mainframe · open profile
          </button>}
          <div
            style={{ position: "fixed", left: "50%", bottom: 92, transform: "translateX(-50%)", zIndex: 41, display: "flex", gap: 10, alignItems: "center" }}
            data-testid="holo-room-view"
          >
            <div className="holo-cut holo-cut-tl holo-hair holo-glass" style={{ padding: "10px 16px", display: "grid", gap: 3, minWidth: 200 }}>
              <span className="holo-label holo-dim holo-label-sm">Room view</span>
              <span className="holo-label holo-ice" style={{ fontSize: 13 }}>
                {focusInfo.name}
              </span>
              <span className="holo-label holo-label-sm holo-dim">
                {focusInfo.category} · {focusInfo.netVotes} votes · FL {holoTag(focusInfo.floors, 2)}
              </span>
            </div>
            <button
              type="button"
              className="holo-btn holo-btn-primary holo-cut holo-cut-br"
              onClick={() => {
                holoSound.play("close");
                onBack();
              }}
              data-testid="holo-back-to-map"
            >
              ◂ Back to map
            </button>
          </div>
        </>
      )}

      {toasts.length > 0 && (
        <div style={{ position: "fixed", top: 96, left: "50%", transform: "translateX(-50%)", zIndex: 45, display: "grid", gap: 8 }}>
          {toasts.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onToastClick?.(t.slug)}
              className="holo-cut holo-cut-br holo-hair holo-glass holo-toast-in"
              style={{ textAlign: "left", padding: "10px 16px", display: "grid", gap: 3, cursor: "pointer", color: "var(--holo-ice)", border: 0, ["--holo-hair-color" as string]: "var(--holo-teal)" }}
              data-testid="holo-neighbor-toast"
            >
              <span className="holo-label holo-label-sm holo-teal" style={{ display: "flex", gap: 7, alignItems: "center" }}>
                <span className="holo-sq" /> New neighbor moved in
              </span>
              <span className="holo-label" style={{ fontSize: 12 }}>
                {t.name} <span className="holo-dim">· {t.category}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

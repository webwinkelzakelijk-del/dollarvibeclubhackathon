"use client";
/**
 * C-3 — the room's DOM layer (no three.js): the ROOM ART laid exactly on the 3D shell's floor (a projective
 * matrix3d of the art plane's 4 projected corners, so it stays glued to the building during the dive), the gold
 * brand sign above the room, the mainframe glow, the owner card + "Back to map" bar, Escape, and a light blur of
 * the city around the room (tier >= 2). Positions are written to element styles from a rAF loop that only runs
 * while a room is open or closing; React renders only when the room changes.
 */
import { useEffect, useRef, useState } from "react";
import type { RoomApi, RoomFrame, RoomSpotFrame } from "./types";
import "./room.css";

type Props = {
  room: Pick<RoomApi, "roomFrame"> | null;
  /** the host's room view slug (null once the visitor asked to leave) */
  focused: string | null;
  onBack: () => void;
  onOpenProfile: (slug: string) => void;
};

/** CSS matrix3d mapping a W x H element (origin 0 0) onto the quad p0 (TL) p1 (TR) p2 (BR) p3 (BL) */
function quadMatrix(q: Float64Array, W: number, H: number): string {
  const x0 = q[0], y0 = q[1], x1 = q[2], y1 = q[3], x2 = q[4], y2 = q[5], x3 = q[6], y3 = q[7];
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  let g = 0, h = 0;
  const det = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) {
    if (Math.abs(det) < 1e-12) return "scale(0)";
    g = (dx3 * dy2 - dx2 * dy3) / det;
    h = (dx1 * dy3 - dx3 * dy1) / det;
  }
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, c = x0;
  const d = y1 - y0 + g * y1, e = y3 - y0 + h * y3, f = y0;
  const m = [a / W, d / W, 0, g / W, b / H, e / H, 0, h / H, 0, 0, 1, 0, c, f, 0, 1];
  return `matrix3d(${m.map((n) => (Number.isFinite(n) ? n.toFixed(8) : "0")).join(",")})`;
}

type Spot = Omit<RoomSpotFrame, "x" | "y" | "ok">;
type Shown = { slug: string; name: string; artUrl: string; owner: string; category: string; votes: number; floors: number; gold: boolean; mf: RoomFrame["mf"]; spots: Spot[]; music: string | null };

/** share the room link (native sheet on phones, else copy to the clipboard) */
async function shareRoom(slug: string, name: string): Promise<string> {
  const url = `${window.location.origin}/p/${encodeURIComponent(slug)}`;
  try {
    if (navigator.share) {
      await navigator.share({ title: `${name} · Vibe Tribe`, url });
      return "Shared";
    }
  } catch {
    return "";
  }
  try {
    await navigator.clipboard.writeText(url);
    return "Link copied";
  } catch {
    return url;
  }
}

export function RoomOverlay({ room, focused, onBack, onOpenProfile }: Props) {
  const [shown, setShown] = useState<Shown | null>(null);
  const shownRef = useRef<string | null>(null);
  const art = useRef<HTMLDivElement>(null);
  const scan = useRef<HTMLDivElement>(null);
  const sign = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const blur = useRef<HTMLDivElement>(null);
  const spotEls = useRef<(HTMLButtonElement | null)[]>([]);
  const [card, setCard] = useState<{ spot: Spot; x: number; y: number } | null>(null);
  const [note, setNote] = useState<{ id: string; text: string } | null>(null);
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);

  // the rAF loop: runs while a room is open (focused) and until the closing transition has finished
  useEffect(() => {
    if (!room) return;
    let raf = 0;
    let idle = 0;
    // last written values: skip all DOM writes while the frame is unchanged (render on demand)
    const last = new Float64Array(14).fill(NaN);
    const same = (fr: RoomFrame) => {
      let eq = true;
      for (let i = 0; i < 8; i++) if (last[i] !== fr.quad[i]) eq = false;
      if (last[8] !== fr.art || last[9] !== fr.ui || last[10] !== fr.veil || last[11] !== fr.sign.x || last[12] !== fr.sign.y || last[13] !== (fr.closing ? 1 : 0)) eq = false;
      if (eq) return true;
      for (let i = 0; i < 8; i++) last[i] = fr.quad[i];
      last[8] = fr.art;
      last[9] = fr.ui;
      last[10] = fr.veil;
      last[11] = fr.sign.x;
      last[12] = fr.sign.y;
      last[13] = fr.closing ? 1 : 0;
      return false;
    };
    const tick = () => {
      const fr = room.roomFrame();
      if (fr && shownRef.current === fr.slug && art.current && same(fr)) {
        raf = requestAnimationFrame(tick);
        return;
      }
      if (fr) {
        idle = 0;
        if (shownRef.current !== fr.slug) {
          shownRef.current = fr.slug;
          const r = fr.room;
          setShown({
            slug: fr.slug,
            name: fr.name,
            artUrl: fr.artUrl,
            owner: r?.profile.ownerName ?? "",
            category: r?.profile.category ?? "",
            votes: r?.netVotes ?? 0,
            floors: fr.floors,
            gold: fr.gold,
            mf: { ...fr.mf },
            spots: fr.spots.map(({ x, y, ok, ...rest }) => (void x, void y, void ok, rest)),
            music: (() => {
              const m = r?.profile.space?.ambient?.music;
              return m && /^https?:\/\//i.test(m) ? m : null;
            })(),
          });
        }
        const el = art.current;
        if (el) {
          if (fr.quadOk && fr.art > 0.001) {
            el.style.transform = quadMatrix(fr.quad, 512, 512);
            el.style.opacity = String(Math.min(1, fr.art * 2.5));
            el.style.clipPath = `inset(0 0 ${((1 - fr.art) * 100).toFixed(2)}% 0)`;
            el.style.visibility = "visible";
            if (scan.current) {
              scan.current.style.top = `${(fr.art * 100).toFixed(2)}%`;
              scan.current.style.opacity = fr.art < 0.995 ? "1" : "0";
            }
          } else el.style.visibility = "hidden";
          el.dataset.mf = fr.ui > 0.5 && !fr.closing ? "1" : "0";
        }
        if (sign.current) {
          sign.current.style.opacity = fr.sign.ok ? String(fr.ui) : "0";
          sign.current.style.transform = `translate3d(${fr.sign.x.toFixed(1)}px, ${fr.sign.y.toFixed(1)}px, 0) translate(-50%, calc(-100% - ${(14 + (1 - fr.ui) * 12).toFixed(1)}px))`;
        }
        if (bar.current) {
          bar.current.style.opacity = String(fr.closing ? Math.min(fr.ui, 1) : Math.max(0.0, fr.ui));
          bar.current.style.transform = `translate(-50%, ${((1 - fr.ui) * 16).toFixed(1)}px)`;
        }
        const live = fr.ui > 0.6 && !fr.closing;
        for (let i = 0; i < fr.spots.length; i++) {
          const el = spotEls.current[i];
          if (!el) continue;
          const sp = fr.spots[i];
          const on = live && sp.ok;
          el.style.opacity = on ? "1" : "0";
          el.style.pointerEvents = on ? "auto" : "none";
          el.style.transform = `translate3d(${sp.x.toFixed(1)}px, ${sp.y.toFixed(1)}px, 0)`;
        }
        if (blur.current) {
          const s = blur.current.style;
          s.opacity = String(fr.veil);
          s.setProperty("--hr-cx", `${fr.center.x.toFixed(0)}px`);
          s.setProperty("--hr-cy", `${fr.center.y.toFixed(0)}px`);
          s.setProperty("--hr-r", `${Math.max(80, fr.center.r).toFixed(0)}px`);
        }
      } else if (shownRef.current) {
        // closed: drop the DOM once the transition is over
        if (++idle > 2) {
          shownRef.current = null;
          setShown(null);
        }
      }
      if (fr || focused || shownRef.current) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [room, focused]);

  // leaving the room: stop the ambient music, close an open hotspot card
  const shownSlug = shown?.slug ?? null;
  useEffect(() => {
    if (focused && focused === shownSlug) return;
    audio.current?.pause();
    audio.current = null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset per-room UI when the room changes
    setPlaying(false);
    setCard(null);
  }, [focused, shownSlug]);
  useEffect(() => () => audio.current?.pause(), []);

  // Escape = back to map (the host closes an open profile first)
  useEffect(() => {
    if (!focused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (card) setCard(null);
      else onBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focused, onBack, card]);

  if (!shown) return null;
  const leaving = !focused || focused !== shown.slug;
  return (
    <>
      <div ref={blur} className="hr-blur" aria-hidden />
      <div ref={art} className="hr-art" data-testid="holo-room-art" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element -- room art is always an <img> (contract), immutable-cached */}
        <img src={shown.artUrl} alt="" draggable={false} />
        <div ref={scan} className="hr-scan" />
        <div
          className="hr-mf"
          style={{
            left: `${((shown.mf.x - 6) / 512) * 100}%`,
            top: `${((shown.mf.y - 6) / 512) * 100}%`,
            width: `${((shown.mf.w + 12) / 512) * 100}%`,
            height: `${((shown.mf.h + 12) / 512) * 100}%`,
          }}
        />
      </div>
      <div ref={sign} className={`hr-sign${shown.gold ? " is-premium" : ""}`} aria-hidden>
        <span className="hr-sign-name">{shown.name}</span>
      </div>
      {shown.spots.map((sp, i) => (
        <button
          key={sp.id}
          ref={(el) => {
            spotEls.current[i] = el;
          }}
          type="button"
          className={`hr-spot hr-spot-${sp.kind}`}
          aria-label={sp.label}
          data-testid={`holo-room-spot-${sp.kind}`}
          onClick={async (e) => {
            if (leaving) return;
            if (sp.kind === "door") return onBack();
            if (sp.kind === "sign") {
              const t = await shareRoom(shown.slug, shown.name);
              if (t) setNote({ id: sp.id, text: t });
              window.setTimeout(() => setNote((n) => (n?.id === sp.id ? null : n)), 2200);
              return;
            }
            if (sp.kind === "screen" && !sp.href) return onOpenProfile(shown.slug);
            if (sp.kind === "hotspot" && (sp.body || sp.price || !sp.href)) {
              const r = e.currentTarget.getBoundingClientRect();
              setCard((c) => (c?.spot.id === sp.id ? null : { spot: sp, x: r.left + r.width / 2, y: r.top }));
              return;
            }
            if (sp.href) window.open(sp.href, "_blank", "noopener,noreferrer");
          }}
          style={{ opacity: 0, pointerEvents: "none" }}
        >
          <span className="hr-spot-dot" aria-hidden />
          <span className="hr-spot-chip">{note?.id === sp.id ? note.text : sp.label}{sp.href && sp.kind !== "hotspot" ? " ↗" : ""}</span>
        </button>
      ))}
      {card && !leaving && (
        <div className="hr-card hr-spot-card" style={{ left: card.x, top: card.y }} role="dialog" aria-label={card.spot.label}>
          <span className="hr-k">{card.spot.hsKind ?? "info"}</span>
          <span className="hr-name">{card.spot.label}</span>
          {card.spot.price && <span className="hr-owner-name">{card.spot.price}</span>}
          {card.spot.body && <span className="hr-spot-body">{card.spot.body}</span>}
          <span style={{ display: "flex", gap: 8, marginTop: 6 }}>
            {card.spot.href && (
              <a className="hr-spot-go" href={card.spot.href} target="_blank" rel="noopener noreferrer">
                Open ↗
              </a>
            )}
            <button type="button" className="hr-spot-go" onClick={() => setCard(null)}>
              Close
            </button>
          </span>
        </div>
      )}
      <div ref={bar} className="hr-bar" data-testid="holo-room-view" style={leaving ? { visibility: "hidden" } : undefined}>
        <div className="hr-card" aria-label={`${shown.name} room`}>
          <span className="hr-k">Room · {shown.category || "Brand"}</span>
          <span className="hr-name">{shown.name}</span>
          {shown.owner && (
            <button type="button" className="hr-owner" onClick={() => onOpenProfile(shown.slug)} tabIndex={-1}>
              <span className="hr-k">Owner</span> <span className="hr-owner-name">{shown.owner}</span>
            </button>
          )}
          {shown.music && (
            <button
              type="button"
              className="hr-owner"
              onClick={() => {
                // never autoplays: the visitor presses play
                if (!audio.current) {
                  audio.current = new Audio(shown.music!);
                  audio.current.loop = true;
                }
                if (playing) audio.current.pause();
                else void audio.current.play().catch(() => setPlaying(false));
                setPlaying(!playing);
              }}
            >
              <span className="hr-k">Ambient</span> <span className="hr-owner-name">{playing ? "❚❚ pause" : "▶ play"}</span>
            </button>
          )}
          <span className="hr-k hr-num">
            {shown.votes} votes · FL {String(shown.floors).padStart(2, "0")}
          </span>
        </div>
        <button type="button" className="hr-back" onClick={onBack} data-testid="holo-back-to-map">
          ◂ Back to map
        </button>
      </div>
    </>
  );
}

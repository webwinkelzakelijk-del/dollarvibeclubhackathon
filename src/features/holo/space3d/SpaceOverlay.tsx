"use client";
/**
 * R-1 — the brand space's DOM layer (no three.js): STEP INSIDE (chamfered gold button + a door hotspot on the first
 * room view's door), the door-shaped portal flash, and inside the space: name tags (decluttered), interaction chips
 * near the visitor, the info card, Back / Escape (space -> first room view; the room's own Escape then -> city).
 * Positions are written to element styles from a rAF loop; React renders only when frame.rev changes.
 */
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { holoSound } from "@/features/holo/ui/sound";
import type { SpaceApi, SpaceFrame } from "./types";
import "./space.css";

type Props = {
  space: (Pick<SpaceApi, "spaceFrame" | "enterSpace" | "exitSpace" | "useSpot" | "stand" | "dismiss"> & Partial<Pick<SpaceApi, "on">> & { readonly inSpace: string | null }) | null;
  /** the host's room view slug */
  focused: string | null;
  /** a profile dialog is open: Escape belongs to it */
  profileOpen?: boolean;
};

type Snap = Pick<SpaceFrame, "phase" | "name" | "size" | "zone" | "seat" | "viewing" | "card"> & {
  tags: Array<{ id: string; name: string; initials: string; color: string; self: boolean; role: string }>;
  spots: Array<{ id: string; kind: string; label: string; near: boolean }>;
};

/** R-3's realtime layer over the space (presence, chat, voice / video, meeting screen, host controls) */
const LiveSpace = lazy(() => import("@/features/live/ui/LiveSpace").then((m) => ({ default: m.LiveSpace })));
type Door = { access: "open" | "ring" | "locked"; canManage: boolean; hasPass: boolean; blocked: boolean } | null;

const ICON: Record<string, string> = { screen: "▣", seat: "◫", doorbell: "◉", plinth: "◆", mainframe: "▤", exit: "◂", downloads: "⇩" };
/** F-4: the room's Downloads panel (approved files + links), opened from a Downloads shelf / brochure stand inside */
const DownloadsShelf = lazy(() => import("@/features/agents/ui/ProfileExtras").then((m) => ({ default: m.DownloadsShelf })));
const touchUI = () => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;

export function SpaceOverlay({ space, focused, profileOpen = false }: Props) {
  const [snap, setSnap] = useState<Snap | null>(null);
  /** the room menu: every thing you can do in this room, in one fixed place (open by default on desktop) */
  const [menu, setMenu] = useState(() => !touchUI());
  const rev = useRef(-1);
  const phaseRef = useRef<string>("");
  const stepRef = useRef<HTMLButtonElement>(null);
  const doorRef = useRef<HTMLButtonElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const tagRefs = useRef<Array<HTMLDivElement | null>>([]);
  const spotRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [touch] = useState(touchUI);
  /** F-4: a Downloads shelf was used inside -> its panel (closed again on leaving the space) */
  const [shelf, setShelf] = useState(false);
  useEffect(() => {
    if (!space?.on) return;
    return space.on("interact", (e) => {
      if (e.kind === "downloads") setShelf(true);
    });
  }, [space]);
  const phaseNow = snap?.phase;
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the panel closes when the visitor leaves the space
    if (phaseNow !== "inside") setShelf(false);
  }, [phaseNow]);
  const [noLive] = useState(() => typeof window !== "undefined" && /[?&]live=0\b/.test(window.location.search));
  // a guest walks in at once: R-3's saved door name, else a generated one (members join with their profile name)
  const [guestName] = useState(() => {
    try {
      const saved = localStorage.getItem("vt_live_name");
      if (saved) return saved;
    } catch {}
    return `Guest ${Math.floor(100 + Math.random() * 900)}`;
  });

  useEffect(() => {
    if (!space || !focused) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- drop the layer when the room view closes
      setSnap(null);
      rev.current = -1;
      return;
    }
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const fr = space.spaceFrame();
      if (!fr) {
        if (phaseRef.current) {
          phaseRef.current = "";
          rev.current = -1;
          setSnap(null);
        }
        return;
      }
      if (fr.rev !== rev.current || fr.phase !== phaseRef.current) {
        rev.current = fr.rev;
        phaseRef.current = fr.phase;
        setSnap({
          phase: fr.phase,
          name: fr.name,
          size: fr.size,
          zone: fr.zone,
          seat: fr.seat,
          viewing: fr.viewing,
          card: fr.card ? { ...fr.card } : null,
          tags: fr.tags.slice(0, fr.nTags).map((t) => ({ id: t.id, name: t.name, initials: t.initials, color: t.color, self: t.self, role: t.role })),
          spots: fr.spots.slice(0, fr.nSpots).map((s) => ({ id: s.id, kind: s.kind, label: s.label, near: s.near })),
        });
      }
      const d = doorRef.current;
      if (d) {
        if (fr.phase === "room" && fr.door.ok) {
          d.style.opacity = "1";
          d.style.transform = `translate3d(${fr.door.x.toFixed(1)}px, ${fr.door.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
        } else d.style.opacity = "0";
      }
      if (flashRef.current) {
        flashRef.current.style.opacity = fr.flash.toFixed(3);
        flashRef.current.style.setProperty("--sp-iris", (fr.phase === "in" ? fr.t : 1 - fr.t).toFixed(3));
      }
      for (let i = 0; i < fr.nTags; i++) {
        const el = tagRefs.current[i];
        const t = fr.tags[i];
        if (!el) continue;
        if (t.ok && fr.phase === "inside") {
          el.style.opacity = "1";
          el.style.transform = `translate3d(${t.x.toFixed(1)}px, ${t.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
          el.dataset.speaking = t.speaking ? "1" : "0";
        } else el.style.opacity = "0";
      }
      for (let i = 0; i < fr.nSpots; i++) {
        const el = spotRefs.current[i];
        const s = fr.spots[i];
        if (!el) continue;
        if (s.ok && s.near && fr.phase === "inside") {
          el.style.visibility = "visible";
          el.style.opacity = "1";
          el.style.transform = `translate3d(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
        } else {
          el.style.opacity = "0";
          el.style.visibility = "hidden";
        }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [space, focused]);

  // Escape inside the space: card / screen -> close it; else back to the first room view. Capture phase, so the
  // room's own Escape (-> city) does not also fire; an open profile keeps its Escape.
  useEffect(() => {
    if (!space) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || profileOpen) return;
      const fr = space.spaceFrame();
      if (!fr || fr.phase === "room") return;
      e.stopImmediatePropagation();
      e.preventDefault();
      if (fr.phase !== "inside") return;
      if (space.dismiss()) return;
      holoSound.play("whoosh");
      void space.exitSpace();
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [space, profileOpen]);

  // R-3's door decides who may step in: OPEN (or a host / an admit pass) walks in, RING rings the bell through
  // R-3's door panel, LOCKED stays out. Without the live layer the door is open.
  const [door, setDoor] = useState<Door>(null);
  useEffect(() => {
    if (!focused) return;
    let dead = false;
    import("@/features/live/client/store")
      .then((m) => m.fetchDoor(focused))
      .then((d) => !dead && setDoor({ access: d.access, canManage: d.canManage, hasPass: d.hasPass, blocked: d.blocked }))
      .catch(() => !dead && setDoor(null));
    return () => {
      dead = true;
    };
  }, [focused]);
  const mayEnter = !door || door.access === "open" || door.canManage || door.hasPass;
  const enter = useCallback(() => {
    if (!space) return;
    if (!mayEnter) {
      if (door?.access === "ring") {
        // R-3's panel rings the bell (phones: open its chip first) and steps us in once the host lets us in
        const chip = document.querySelector<HTMLButtonElement>('[data-testid="live-room-door-chip"]');
        chip?.click();
        window.setTimeout(() => document.querySelector<HTMLButtonElement>('[data-testid="live-ring"]')?.click(), chip ? 60 : 0);
      }
      return;
    }
    holoSound.play("whoosh");
    void space.enterSpace();
  }, [space, mayEnter, door]);

  if (!space || !snap) return null;
  const inside = snap.phase === "inside";
  const moving = snap.phase === "in" || snap.phase === "out";
  return (
    <>
      {snap.phase === "room" && (
        <>
          <button ref={doorRef} type="button" className="sp-door" style={{ opacity: 0 }} onClick={enter} aria-label={`Step inside ${snap.name || "the brand space"} (door)`} data-testid="holo-space-door">
            <span className="sp-door-ring" />
          </button>
          <button ref={stepRef} type="button" className="sp-step holo-cut holo-cut-br" onClick={enter} data-testid="holo-step-inside" data-access={door?.access ?? "open"} disabled={!mayEnter && door?.access === "locked"}>
            <span className="sp-step-k">Brand space{door && door.access !== "open" ? ` · ${door.access === "ring" ? "ring to enter" : "locked"}` : ""}</span>
            <span className="sp-step-l">{mayEnter ? "Step inside ▸" : door?.access === "ring" ? "Ring the bell ◉" : "Locked"}</span>
          </button>
        </>
      )}
      <div ref={flashRef} className="sp-flash" aria-hidden style={{ opacity: 0 }}>
        <div className="sp-iris" />
      </div>
      {(inside || moving) && (
        <div className={`sp-layer${inside ? " is-in" : ""}`} data-testid="holo-space">
          <div className="sp-vignette" aria-hidden />
          <div className="sp-head holo-cut holo-cut-br" aria-live="polite">
            <span className="sp-k">Brand space · {snap.size}</span>
            <span className="sp-name">{snap.name}</span>
            {snap.zone && (
              <span className="sp-zone" data-testid="holo-space-zone">
                <span className="holo-sq" /> {snap.zone}
              </span>
            )}
          </div>
          <div className="sp-menu" data-testid="holo-space-menu">
            <button type="button" className="sp-menu-t holo-cut holo-cut-br" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
              <span className="holo-sq" /> Room menu <span className="sp-menu-c">{menu ? "–" : "+"}</span>
            </button>
            {menu && (
              <div className="sp-menu-list">
                {snap.spots
                  .filter((sp, i, all) => sp.kind !== "exit" && sp.kind !== "seat" && all.findIndex((o) => o.label === sp.label) === i)
                  .slice(0, 9)
                  .map((sp) => (
                    <button
                      key={"m" + sp.id}
                      type="button"
                      className={`sp-menu-i is-${sp.kind}`}
                      onClick={() => {
                        holoSound.play("hover");
                        space.useSpot(sp.id);
                      }}
                    >
                      <span className="sp-chip-i">{ICON[sp.kind] ?? "◇"}</span> {sp.label}
                    </button>
                  ))}
                {snap.spots.some((sp) => sp.kind === "seat") && (
                  <button type="button" className="sp-menu-i" onClick={() => space.useSpot(snap.spots.find((sp) => sp.kind === "seat")!.id)}>
                    <span className="sp-chip-i">{ICON.seat}</span> Take a seat
                  </button>
                )}
                <button type="button" className="sp-menu-i" onClick={() => void space.exitSpace()}>
                  <span className="sp-chip-i">{ICON.exit}</span> Back to the room
                </button>
              </div>
            )}
          </div>
          <div className="sp-help" aria-hidden>
            {touch ? "Tap to walk · two fingers to orbit · pinch to zoom" : "Click to walk · WASD / arrows · drag to orbit · scroll to zoom"}
          </div>
          {snap.tags.map((t, i) => (
            <div key={t.id + i} ref={(el) => void (tagRefs.current[i] = el)} className={`sp-tag${t.self ? " is-self" : ""}`} style={{ opacity: 0, ["--sp-c" as string]: t.color }}>
              <span className="sp-ini">{t.initials}</span>
              <span className="sp-tn">{t.self ? (t.name && t.name !== "Guest" ? `${t.name} · you` : "You") : t.name}</span>
              {t.role !== "guest" && <span className="sp-role">{t.role}</span>}
            </div>
          ))}
          {snap.spots.map((s, i) => (
            <button
              key={s.id}
              ref={(el) => void (spotRefs.current[i] = el)}
              type="button"
              className={`sp-chip is-${s.kind}`}
              style={{ opacity: 0, visibility: "hidden" }}
              onClick={() => {
                holoSound.play(s.kind === "doorbell" ? "open" : "hover");
                space.useSpot(s.id);
              }}
              data-testid={`holo-space-spot-${s.kind}`}
            >
              <span className="sp-chip-i">{ICON[s.kind] ?? "◇"}</span> {s.label}
            </button>
          ))}
          {snap.card && (
            <div className="sp-card holo-cut holo-cut-br" data-testid="holo-space-card">
              <span className="sp-k">{snap.card.kind === "plinth" ? "Product" : snap.card.kind === "doorbell" ? "Doorbell" : "Screen"}</span>
              <span className="sp-card-t">{snap.card.title}</span>
              {snap.card.price && <span className="sp-card-p">{snap.card.price}</span>}
              {snap.card.body && <span className="sp-card-b">{snap.card.body}</span>}
              {snap.card.link && (
                <a className="holo-btn holo-btn-sm holo-btn-gold holo-cut holo-cut-br" href={snap.card.link} target="_blank" rel="noopener noreferrer">
                  Open ↗
                </a>
              )}
            </div>
          )}
          {inside && focused && shelf && (
            <Suspense fallback={null}>
              <DownloadsShelf key={focused} slug={focused} name={snap.name} open onClose={() => setShelf(false)} />
            </Suspense>
          )}
          {inside && focused && !noLive && (
            <div className="sp-live">
              <Suspense fallback={null}>
                <LiveSpace slug={focused} name={guestName} onLeave={() => void space.exitSpace()} hideTiles={false} />
              </Suspense>
            </div>
          )}
          <div className="sp-bar">
            {snap.seat && (
              <button type="button" className="holo-btn holo-btn-sm holo-btn-glass holo-cut holo-cut-tl" onClick={() => space.stand()} data-testid="holo-space-stand">
                Stand up
              </button>
            )}
            <button
              type="button"
              className="sp-back holo-btn holo-btn-sm holo-btn-glass holo-cut holo-cut-tl"
              onClick={() => {
                holoSound.play("whoosh");
                void space.exitSpace();
              }}
              data-testid="holo-space-back"
            >
              ◂ Back to the room
            </button>
          </div>
        </div>
      )}
    </>
  );
}

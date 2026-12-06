"use client";
/**
 * C-2 — the city's DOM layer (mounted by BlocksOverlay, palette + HOLO HUD classes from C-1's kit):
 *  - OWNER HOVER CARD anchored to the hovered building: brand, "by OWNER · category", metric, votes, Open room.
 *    Hover intent: it stays while the pointer travels onto it, so "Open room" is clickable.
 *  - RING CURSOR: a ring that eases after the pointer and magnetically snaps / scales to the hovered building
 *    with a small crosshair; the native cursor is hidden over the canvas only; off on touch / coarse pointers.
 *  - BRAND SEARCH (top centre): type a name, Enter / click flies to that building and pins its card.
 *  - VIGNETTE: darkness around the slab (pointer-events none).
 * Positions are written to element styles from rAF (never through React state per frame).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { LiveRoom } from "@/lib/rooms";
import { holoTag } from "@/features/holo/tokens";
import { holoSound } from "@/features/holo/ui/sound";
import { launchPhase, type WorldLaunches } from "@/features/launches/types";
import type { BlocksHandle } from "./types";
import { DEFAULT_SPONSORED, HUB_ID } from "./layout";

type Props = {
  blocks: BlocksHandle | null;
  hovered: string | null;
  focused: string | null;
  onOpenRoom?: (slug: string) => void;
};

const finePointer = () => typeof window !== "undefined" && !!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;


export function CityOverlay({ blocks, hovered, focused, onOpenRoom }: Props) {
  const [fine, setFine] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the pointer type once on mount
    setFine(finePointer());
  }, []);
  const roomOf = (slug: string): LiveRoom | null => blocks?.room?.(slug) ?? null;
  const open = (slug: string) => {
    if (onOpenRoom) onOpenRoom(slug);
    else {
      holoSound.play("whoosh");
      void blocks?.focus(slug);
    }
  };

  /* ------------------------------------------------ hover card (with intent) ------------------------------- */
  const [cardSlug, setCardSlug] = useState<string | null>(null);
  const overCard = useRef(false);
  const pinnedUntil = useRef(0);
  useEffect(() => {
    if (focused) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the room view closes the card
      setCardSlug(null);
      return;
    }
    if (hovered && hovered !== HUB_ID) {
      setCardSlug(hovered);
      return;
    }
    const t = window.setTimeout(() => {
      if (!overCard.current && performance.now() > pinnedUntil.current) setCardSlug(null);
    }, 420);
    return () => window.clearTimeout(t);
  }, [hovered, focused]);
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!blocks || !cardSlug) return;
    let raf = 0;
    const tick = () => {
      const el = card.current;
      const box = blocks.screenBox(cardSlug);
      if (el) {
        if (box) {
          const vw = window.innerWidth;
          const w = el.offsetWidth || 240;
          const h = el.offsetHeight || 150;
          // right of the building; flip left near the edge; clamp inside the screen
          let x = box.x + box.width + 14;
          if (x + w > vw - 12) x = box.x - w - 14;
          x = Math.max(12, Math.min(vw - w - 12, x));
          const y = Math.max(70, Math.min(window.innerHeight - h - 70, box.y + box.height * 0.2 - 10));
          el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
          el.style.opacity = "1";
        } else el.style.opacity = "0";
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [blocks, cardSlug]);
  const info = blocks && cardSlug ? blocks.info(cardSlug) : null;
  const room = cardSlug ? roomOf(cardSlug) : null;

  /* ------------------------------------------------ ring cursor -------------------------------------------- */
  const ring = useRef<HTMLDivElement>(null);
  const hoveredRef = useRef<string | null>(null);
  useEffect(() => {
    hoveredRef.current = hovered && !focused ? hovered : null;
  }, [hovered, focused]);
  useEffect(() => {
    if (!fine || !blocks) return;
    const canvas = document.querySelector<HTMLCanvasElement>("canvas.hw-canvas") ?? document.querySelector("canvas");
    if (!canvas) return;
    const style = document.createElement("style");
    style.textContent = `canvas.hw-canvas{cursor:none!important}`;
    document.head.appendChild(style);
    const st = { x: -100, y: -100, tx: -100, ty: -100, s: 34, ts: 34, on: 0, ton: 0, snap: 0, last: performance.now() };
    let raf = 0;
    const loop = () => {
      raf = 0;
      const now = performance.now();
      const dt = Math.min(0.05, (now - st.last) / 1000);
      st.last = now;
      const hs = hoveredRef.current;
      const box = hs ? blocks.screenBox(hs) : null;
      let gx = st.tx;
      let gy = st.ty;
      let gs = 34;
      let snap = 0;
      if (box && hs !== HUB_ID) {
        // magnetic: the ring pulls to the building centre and wraps it
        gx = st.tx + (box.x + box.width / 2 - st.tx) * 0.15; // a light pull only: the ring stays with the pointer
        gy = st.ty + (box.y + box.height / 2 - st.ty) * 0.15;
        gs = 50; // grows a little on a building instead of wrapping it
        snap = 1;
      }
      const k = 1 - Math.exp(-(snap ? 16 : 26) * dt);
      st.x += (gx - st.x) * k;
      st.y += (gy - st.y) * k;
      st.s += (gs - st.s) * (1 - Math.exp(-14 * dt));
      st.on += (st.ton - st.on) * (1 - Math.exp(-14 * dt));
      st.snap += (snap - st.snap) * (1 - Math.exp(-14 * dt));
      const el = ring.current;
      if (el) {
        el.style.transform = `translate3d(${st.x.toFixed(1)}px, ${st.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
        el.style.width = el.style.height = `${st.s.toFixed(1)}px`;
        el.style.opacity = st.on.toFixed(3);
        el.dataset.snap = st.snap > 0.5 ? "1" : "0";
      }
      const moving = Math.abs(gx - st.x) + Math.abs(gy - st.y) + Math.abs(gs - st.s) > 0.3 || Math.abs(st.ton - st.on) > 0.01 || snap;
      if (moving) raf = requestAnimationFrame(loop);
    };
    const kick = () => {
      if (!raf) {
        st.last = performance.now();
        raf = requestAnimationFrame(loop);
      }
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      st.tx = e.clientX;
      st.ty = e.clientY;
      const over = e.target === canvas;
      st.ton = over ? 1 : 0;
      if (over && st.on < 0.05 && st.x < 0) {
        st.x = st.tx;
        st.y = st.ty;
      }
      kick();
    };
    const onLeave = () => {
      st.ton = 0;
      kick();
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    canvas.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
      style.remove();
    };
  }, [fine, blocks]);

  /* ------------------------------------------------ business badges: Flagship = premium gold ---------------- */
  const [badges, setBadges] = useState<Record<string, { plan?: string; flagship?: boolean } | undefined>>({});
  useEffect(() => {
    if (!blocks) return;
    let stop = false;
    const t = window.setTimeout(async () => {
      try {
        const r = await fetch("/api/business/badges", { cache: "no-store" });
        if (!r.ok || stop) return;
        const d = (await r.json()) as { badges?: Record<string, { plan?: string; flagship?: boolean }> };
        const b = d.badges ?? {};
        setBadges(b);
        const gold = Object.entries(b)
          .filter(([, v]) => v?.flagship || String(v?.plan ?? "").toLowerCase() === "flagship")
          .map(([k]) => k);
        blocks.setSponsored([...DEFAULT_SPONSORED, ...gold]);
      } catch {}
    }, 1200);
    return () => {
      stop = true;
      window.clearTimeout(t);
    };
  }, [blocks]);

  /* ------------------------------------------------ data streams (live launches + people online in a room) ---- */
  useEffect(() => {
    if (!blocks) return;
    let stop = false;
    let timer = 0;
    const poll = async () => {
      if (stop) return;
      if (!document.hidden) {
        const list: { slug: string; kind: "online" | "launch" }[] = [];
        try {
          const r = await fetch("/api/launches", { cache: "no-store" });
          if (r.ok) {
            const d = (await r.json()) as WorldLaunches;
            const now = Date.now();
            // launch beacon: live now, or starting within the next 24 h
            for (const l of d.launches ?? []) {
              const ph = l.roomSlug ? launchPhase(l, now) : "ended";
              if (ph === "live" || (ph === "upcoming" && Date.parse(l.startsAt) - now < 24 * 3600_000)) list.push({ slug: l.roomSlug, kind: "launch" });
            }
          }
        } catch {}
        try {
          const r = await fetch("/api/connect/online", { cache: "no-store" });
          if (r.ok) {
            const d = (await r.json()) as { people?: { roomSlug: string | null }[] };
            for (const p of d.people ?? []) if (p.roomSlug) list.push({ slug: p.roomSlug, kind: "online" });
          }
        } catch {}
        // ?streams=demo: every brand streams (premium = launch) — for screenshots and stage demos
        if (new URLSearchParams(window.location.search).get("streams") === "demo")
          for (const b of blocks.all()) list.push({ slug: b.slug, kind: b.gold ? "launch" : "online" });
        if (!stop) blocks.setStreams(list);
      }
      timer = window.setTimeout(poll, 30_000);
    };
    // after the entry settles (never on the critical path)
    timer = window.setTimeout(poll, 2500);
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [blocks]);

  /* ------------------------------------------------ search -------------------------------------------------- */
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [openList, setOpenList] = useState(false);
  const all = useMemo(() => (blocks ? blocks.all() : []), [blocks, openList]); // eslint-disable-line react-hooks/exhaustive-deps
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return all
      .filter((b) => b.name.toLowerCase().includes(s) || b.slug.includes(s) || b.category.toLowerCase().includes(s))
      .sort((a, b) => Number(b.name.toLowerCase().startsWith(s)) - Number(a.name.toLowerCase().startsWith(s)))
      .slice(0, 6);
  }, [q, all]);
  const go = (slug: string) => {
    if (!blocks) return;
    holoSound.play("whoosh");
    setOpenList(false);
    setQ("");
    pinnedUntil.current = performance.now() + 5000;
    void blocks.flyToBrand(slug).then(() => {
      setCardSlug(slug);
      pinnedUntil.current = performance.now() + 4000;
      window.setTimeout(() => {
        if (!overCard.current && performance.now() > pinnedUntil.current && !hoveredRef.current) setCardSlug((c) => (c === slug ? null : c));
      }, 4200);
    });
  };

  if (!blocks) return null;
  return (
    <>
      <div className="city-vignette" aria-hidden />

      {fine && (
        <div ref={ring} className="city-ring" aria-hidden style={{ opacity: 0 }}>
          <i className="city-ring-x" />
          <i className="city-ring-y" />
          <i className="city-ring-dot" />
        </div>
      )}

      {!focused && (
        <div className="city-search" role="search">
          <input
            className="holo-input holo-cut holo-cut-br holo-cut-sm"
            type="search"
            aria-label="Search brands"
            placeholder="Search brands"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
              setOpenList(true);
            }}
            onFocus={() => setOpenList(true)}
            onBlur={() => window.setTimeout(() => setOpenList(false), 150)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSel((s) => Math.min(hits.length - 1, s + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSel((s) => Math.max(0, s - 1));
              } else if (e.key === "Enter" && hits[sel]) {
                e.preventDefault();
                go(hits[sel].slug);
                (e.target as HTMLInputElement).blur();
              } else if (e.key === "Escape") {
                setQ("");
                (e.target as HTMLInputElement).blur();
              }
            }}
            data-testid="city-search"
          />
          {openList && hits.length > 0 && (
            <ul className="city-search-list holo-cut holo-cut-br holo-cut-sm" role="listbox" aria-label="Brands">
              {hits.map((h, i) => (
                <li key={h.slug} role="option" aria-selected={i === sel}>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => go(h.slug)} className={i === sel ? "is-sel" : ""}>
                    <span className={h.gold ? "holo-gold" : ""}>{h.name}</span>
                    <span className="city-dim">{h.category}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {info && !focused && (
        <div
          ref={card}
          className={`city-card holo-cut holo-cut-br${info.gold ? " is-gold" : ""}`}
          style={{ opacity: 0 }}
          data-testid="holo-block-label"
          onPointerEnter={() => (overCard.current = true)}
          onPointerLeave={() => {
            overCard.current = false;
            window.setTimeout(() => {
              if (!overCard.current && !hoveredRef.current && performance.now() > pinnedUntil.current) setCardSlug(null);
            }, 300);
          }}
        >
          <div className="city-card-name">
            <i className="city-card-sq" />
            {info.name}
            {room?.isDemo && <span className="city-card-tag" title="Fictional demo brand">DEMO</span>}
            {!room?.isDemo && badges[info.slug]?.plan && <span className="city-card-tag is-plan">{badges[info.slug]!.plan}</span>}
          </div>
          <div className="city-card-by">
            by <b>{room?.profile.ownerName ?? info.name}</b> · {info.category}
          </div>
          {room?.profile.metric && (
            <div className="city-card-metric">
              <b>{room.profile.metric.value}</b> {room.profile.metric.label}
            </div>
          )}
          <div className="city-card-stats">
            <span>
              <b>{info.netVotes}</b> votes
            </span>
            <span>FL {holoTag(info.floors, 2)}</span>
          </div>
          <button type="button" className="city-card-open holo-btn holo-btn-sm holo-cut holo-cut-br holo-cut-sm" onClick={() => open(info.slug)}>
            Open room ›
          </button>
        </div>
      )}

      <style>{CSS}</style>
    </>
  );
}

const CSS = `
.city-vignette { position: fixed; inset: 0; pointer-events: none; z-index: 1;
  background: radial-gradient(ellipse 78% 72% at 50% 52%, rgba(7,9,13,0) 55%, rgba(7,9,13,0.55) 85%, rgba(7,9,13,0.85) 100%); }
.city-ring { position: fixed; left: 0; top: 0; z-index: 60; pointer-events: none; border-radius: 50%;
  border: 1.5px solid rgba(244,241,233,0.92); box-shadow: 0 0 0 1px rgba(7,9,13,0.35); will-change: transform, width, height;
  transition: border-color .2s; }
.city-ring[data-snap="1"] { border-color: #72C6BD; box-shadow: 0 0 10px rgba(114,198,189,0.35); }
.city-ring-dot { position: absolute; left: 50%; top: 50%; width: 4px; height: 4px; margin: -2px 0 0 -2px; border-radius: 50%; background: #F4F1E9; }
.city-ring-x, .city-ring-y { position: absolute; left: 50%; top: 50%; background: #72C6BD; opacity: 0; transition: opacity .2s; }
.city-ring-x { width: 14px; height: 1px; margin: 0 0 0 -7px; }
.city-ring-y { width: 1px; height: 14px; margin: -7px 0 0 0; }
.city-ring[data-snap="1"] .city-ring-x, .city-ring[data-snap="1"] .city-ring-y { opacity: 1; }
.city-ring[data-snap="1"] .city-ring-dot { background: #72C6BD; }
.city-search { position: fixed; top: 100px; left: 50%; transform: translateX(-50%); width: min(280px, 40vw); z-index: 46; }
.city-search .holo-input { width: 100%; height: 36px; font-size: 12px; }
.city-search-list { list-style: none; margin: 6px 0 0; padding: 4px; background: rgba(16,21,29,0.96); border: 1px solid rgba(86,102,117,0.6); }
.city-search-list button { display: flex; width: 100%; justify-content: space-between; gap: 10px; padding: 8px 10px; background: none; border: 0;
  color: #F4F1E9; font: 600 11px/1.2 var(--font-holo-mono), ui-monospace, monospace; letter-spacing: .08em; text-transform: uppercase; cursor: pointer; text-align: left; }
.city-search-list button.is-sel, .city-search-list button:hover { background: rgba(114,198,189,0.12); color: #72C6BD; }
.city-dim { color: #8593A1; font-weight: 400; }
@media (max-width: 640px) { .city-search { top: 84px; width: calc(100vw - 140px); } }
.city-card { position: fixed; left: 0; top: 0; z-index: 42; min-width: 230px; max-width: 290px; padding: 12px 14px 12px;
  display: grid; gap: 6px; background: rgba(16,21,29,0.95); color: #F4F1E9; will-change: transform; transition: opacity .2s;
  box-shadow: inset 0 0 0 1px rgba(244,241,233,0.35); font: 500 11px/1.35 var(--font-holo-mono), ui-monospace, monospace; letter-spacing: .06em; }
.city-card.is-gold { box-shadow: inset 0 0 0 1px rgba(242,192,107,0.75); }
.city-card-name { display: flex; align-items: center; gap: 8px; font: 800 14px/1.1 var(--font-holo-mono), ui-monospace, monospace; letter-spacing: .12em; text-transform: uppercase; }
.city-card-tag { margin-left: auto; padding: 2px 6px 1px; font: 700 9px/1.2 var(--font-holo-mono), ui-monospace, monospace; letter-spacing: .14em;
  color: #10151D; background: #566675; }
.city-card-tag.is-plan { background: none; color: #F2C06B; box-shadow: inset 0 0 0 1px rgba(242,192,107,0.7); text-transform: uppercase; }
.city-card-sq { width: 8px; height: 8px; background: #72C6BD; flex: none; }
.city-card.is-gold .city-card-sq { background: #F2C06B; }
.city-card-by { color: #8593A1; text-transform: uppercase; font-size: 10px; }
.city-card-by b { color: #F2C06B; font-weight: 700; }
.city-card-metric { text-transform: uppercase; font-size: 10px; color: #F4F1E9; }
.city-card-metric b { font-size: 13px; color: #72C6BD; }
.city-card-stats { display: flex; justify-content: space-between; text-transform: uppercase; font-size: 10px; color: #8593A1;
  border-top: 1px solid rgba(86,102,117,0.5); padding-top: 6px; }
.city-card-stats b { color: #F4F1E9; }
.city-card-open { justify-self: start; margin-top: 2px; }
@media (prefers-reduced-motion: reduce) { .city-ring, .city-card { transition: none; } }
`;

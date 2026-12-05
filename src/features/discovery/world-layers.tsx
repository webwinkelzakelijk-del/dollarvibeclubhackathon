"use client";
import { useEffect, useMemo, useState } from "react";
import { useWorld } from "@/extensions/world-context";
import type { RoomProps } from "@/extensions/types";
import { cellTop, roomArtBox, TILE_H, TILE_W, worldToCell } from "@/lib/iso";
import type { LiveRoom } from "@/lib/rooms";
import { ago, graphEdges, isNewArrival, type Match } from "./match";
import { routeBetween, type Route } from "./routing";
import { ensureMatches, hoverStore, matchesStore, tourStore, useStore } from "./store";
import { DiscoveryStyles } from "./styles";

/* ---------------------------------- model ----------------------------------- */

type Walk = { a: string; b: string; score: number; intro: string; route: Route };
type Model = { walks: Walk[]; bounds: { left: number; top: number; width: number; height: number } };

const modelCache = { key: "", model: null as Model | null };

/** Routed walkways for the current match graph; memoised module-wide so Ground + Sky share one computation. */
function useWalkways(): Model | null {
  const { rooms } = useWorld();
  const worldKey = useMemo(() => rooms.map((r) => `${r.slug}:${r.versionId}:${r.x},${r.y}`).sort().join("|"), [rooms]);
  useEffect(() => ensureMatches(worldKey), [worldKey]);
  const data = useStore(matchesStore);
  return useMemo(() => {
    if (!data || !rooms.length) return null;
    const key = `${worldKey}#${data.sig}#${data.source}#${Object.values(data.matches).flat().length}`;
    if (modelCache.key === key && modelCache.model) return modelCache.model;
    const by = new Map(rooms.map((r) => [r.slug, r]));
    const xs = rooms.map((r) => r.x).concat([0, 1]);
    const ys = rooms.map((r) => r.y).concat([0, 1]);
    const b = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
    const walks: Walk[] = [];
    for (const e of graphEdges(data.matches)) {
      const ra = by.get(e.a);
      const rb = by.get(e.b);
      if (!ra || !rb) continue;
      const route = routeBetween(ra, rb, b);
      if (route) walks.push({ ...e, route });
    }
    const corners = [cellTop(b.minX - 2, b.minY - 2), cellTop(b.maxX + 3, b.maxY + 3), cellTop(b.minX - 2, b.maxY + 3), cellTop(b.maxX + 3, b.minY - 2)];
    const left = Math.min(...corners.map((c) => c.x));
    const top = Math.min(...corners.map((c) => c.y));
    const model: Model = {
      walks,
      bounds: { left, top, width: Math.max(...corners.map((c) => c.x)) - left, height: Math.max(...corners.map((c) => c.y)) - top },
    };
    modelCache.key = key;
    modelCache.model = model;
    return model;
  }, [data, rooms, worldKey]);
}

/** The room whose walkways glow: hovered > current tour stop > entered > open profile. */
function useActiveSlug(): { slug: string | null; why: "hover" | "tour" | "entered" | "profile" | null } {
  const hover = useStore(hoverStore);
  const tour = useStore(tourStore);
  const { enteredSlug, profileSlug } = useWorld();
  const tourSlug = tour.status === "playing" || tour.status === "paused" ? tour.script?.stops[tour.index]?.slug ?? null : null;
  if (hover) return { slug: hover, why: "hover" };
  if (tourSlug) return { slug: tourSlug, why: "tour" };
  if (enteredSlug) return { slug: enteredSlug, why: "entered" };
  if (profileSlug) return { slug: profileSlug, why: "profile" };
  return { slug: null, why: null };
}

function useReducedMotion(): boolean {
  const [r, setR] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    setR(mq.matches);
    const on = () => setR(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return r;
}

/** Track which room the (mouse) pointer is over, via the host's screenToWorld + iso inverse. No DOM hit areas. */
function usePointerHover() {
  const { camera, rooms } = useWorld();
  useEffect(() => {
    const by = new Map(rooms.map((r) => [`${r.x},${r.y}`, r.slug]));
    let raf = 0;
    let last: PointerEvent | null = null;
    const apply = () => {
      raf = 0;
      if (!last) return;
      const t = last.target as Element | null;
      // Ignore the pointer while it is over HUD / panels / profile UI (anything outside the world stage).
      if (t?.closest?.("[data-vt-ui],.vtd-hud,.vtd-tour,button,input,a,[role=dialog]")) {
        hoverStore.set(null);
        return;
      }
      const w = camera.screenToWorld(last.clientX, last.clientY);
      const c = worldToCell(w.x, w.y);
      hoverStore.set(by.get(`${Math.floor(c.x)},${Math.floor(c.y)}`) ?? null);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      last = e;
      if (!raf) raf = requestAnimationFrame(apply);
    };
    const leave = () => hoverStore.set(null);
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      cancelAnimationFrame(raf);
    };
  }, [camera, rooms]);
}

/* -------------------------------- GroundLayer -------------------------------- */

/** Faint glowing network of every match + bright, flowing walkways for the active room. Under the rooms. */
function isMine(w: { a: string; b: string }, slug: string, mine: Match[] | undefined): boolean {
  const other = w.a === slug ? w.b : w.b === slug ? w.a : null;
  return Boolean(other && (!mine || mine.some((m) => m.slug === other)));
}

export function WalkwaysGround() {
  const model = useWalkways();
  const data = useStore(matchesStore);
  const { slug } = useActiveSlug();
  usePointerHover();
  if (!model) return <DiscoveryStyles />;
  const { left, top, width, height } = model.bounds;
  return (
    <>
      <DiscoveryStyles />
      <svg
        className="vtd"
        aria-hidden
        width={width}
        height={height}
        viewBox={`${left} ${top} ${width} ${height}`}
        style={{ position: "absolute", left, top, overflow: "visible", pointerEvents: "none" }}
      >
        <g className="vtd-net" fill="none" strokeLinecap="round" strokeLinejoin="round">
          {model.walks.map((w) => (
            <g key={`${w.a}|${w.b}`} opacity={slug && isMine(w, slug, data?.matches[slug]) ? 0 : 1}>
              <path d={w.route.d} stroke="#72C6BD" strokeOpacity={0.14} strokeWidth={26} />
              <path d={w.route.d} stroke="#72C6BD" strokeOpacity={0.35} strokeWidth={3} />
              <path d={w.route.d} stroke="#BFF3EC" strokeOpacity={0.9} strokeWidth={6} strokeDasharray="0.1 22" />
            </g>
          ))}
        </g>
        {slug &&
          model.walks
            .filter((w) => isMine(w, slug, data?.matches[slug]))
            .map((w) => (
              <g key={`hl-${w.a}|${w.b}`} fill="none" strokeLinecap="round" strokeLinejoin="round">
                <path d={w.route.d} stroke="#F2C06B" strokeOpacity={0.22} strokeWidth={30} />
                <path d={w.route.d} stroke="#F2C06B" strokeOpacity={0.9} strokeWidth={6} />
              </g>
            ))}
      </svg>
    </>
  );
}

/* --------------------------------- SkyLayer ---------------------------------- */

/** Over the rooms: travelling light pulses on the active walkways + intro labels on hover. */
export function WalkwaysSky() {
  const model = useWalkways();
  const { slug, why } = useActiveSlug();
  const { rooms, camera } = useWorld();
  const reduced = useReducedMotion();
  const [zoom, setZoom] = useState(() => camera.get().zoom || 1);
  useEffect(() => camera.onChange((c) => setZoom(c.zoom || 1)), [camera]);
  const data = useStore(matchesStore);
  if (!model || !slug) return null;
  const active = model.walks.filter((w) => isMine(w, slug, data?.matches[slug]));
  if (!active.length) return null;
  const by = new Map(rooms.map((r) => [r.slug, r]));
  const mine: Match[] = data?.matches[slug] ?? [];
  const { left, top, width, height } = model.bounds;
  const labelScale = Math.min(2.2, Math.max(0.7, 0.9 / zoom));
  const showLabels = why === "hover" || why === "entered";
  return (
    <div className="vtd" style={{ position: "absolute", left: 0, top: 0, pointerEvents: "none" }}>
      <svg aria-hidden width={width} height={height} viewBox={`${left} ${top} ${width} ${height}`} style={{ position: "absolute", left, top, overflow: "visible" }}>
        {active.map((w) => {
          // pulses always travel AWAY from the active room
          const forward = w.a === slug;
          const dur = Math.max(1.6, w.route.length / 260);
          return (
            <g key={`${w.a}|${w.b}`} fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path d={w.route.d} stroke="#F2C06B" strokeOpacity={0.5} strokeWidth={3} strokeDasharray="18 22" className={reduced ? undefined : "vtd-flow"} style={forward ? undefined : { animationDirection: "reverse" }} />
              {!reduced &&
                [0, 0.5].map((off) => (
                  <circle key={off} r={9} fill="#FFF4D6" opacity={0.95}>
                    <animateMotion dur={`${dur}s`} begin={`${-off * dur}s`} repeatCount="indefinite" path={w.route.d} keyPoints={forward ? "0;1" : "1;0"} keyTimes="0;1" calcMode="linear" />
                  </circle>
                ))}
              {[w.route.points[0], w.route.points[w.route.points.length - 1]].map((p, i) => (
                <circle key={i} className={reduced ? undefined : "vtd-node"} cx={p.x} cy={p.y} r={10} fill="#F2C06B" stroke="#10151D" strokeWidth={3} />
              ))}
            </g>
          );
        })}
      </svg>
      {showLabels && (() => {
        const me = by.get(slug);
        if (!me || !mine.length) return null;
        const top = cellTop(me.x, me.y);
        return (
          <>
            {mine.map((m) => {
              const o = by.get(m.slug);
              if (!o) return null;
              const t = cellTop(o.x, o.y);
              return (
                <div key={`pill-${m.slug}`} className="vtd-label" style={{ left: t.x, top: t.y - 30, transform: `translate(-50%, -100%) scale(${labelScale})` }}>
                  <div className="vtd-pill">{o.profile.name}</div>
                </div>
              );
            })}
            <div className="vtd-label" style={{ left: top.x, top: top.y - 70, transform: `translate(-50%, -100%) scale(${labelScale})` }}>
              <div className="vtd-label-card">
                <b>{me.profile.name} should meet</b>
                {mine.map((m) => (
                  <div key={m.slug} className="vtd-label-row">
                    <span>{by.get(m.slug)?.profile.name}</span> {m.intro}
                  </div>
                ))}
              </div>
            </div>
          </>
        );
      })()}
    </div>
  );
}

/* -------------------------------- TileOverlay -------------------------------- */

/** "NEW" ribbon + floor shimmer on new arrivals; gold floor ring on the active room's matches. */
export function DiscoveryTile({ room }: RoomProps) {
  const { slug } = useActiveSlug();
  const data = useStore(matchesStore);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const isMatch = Boolean(slug && slug !== room.slug && data?.matches[slug]?.some((m) => m.slug === room.slug));
  const isNew = now !== null && isNewArrival(room, now);
  if (!isMatch && !isNew) return null;
  const box = roomArtBox(room.x, room.y);
  return (
    <div className="vtd vtd-new" style={{ left: box.left, top: box.top, width: box.width, height: box.height }} aria-hidden>
      <DiscoveryStyles />
      <svg width={box.width} height={box.height} viewBox={`0 0 ${TILE_W} ${TILE_W}`} style={{ overflow: "visible" }}>
        <defs>
          <clipPath id={`vtd-floor-${room.slug}`}>
            <polygon points={floorPts()} />
          </clipPath>
          <linearGradient id={`vtd-sh-${room.slug}`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#FFF4D6" stopOpacity="0" />
            <stop offset=".5" stopColor="#FFF4D6" stopOpacity=".22" />
            <stop offset="1" stopColor="#FFF4D6" stopOpacity="0" />
          </linearGradient>
        </defs>
        {isMatch && <polygon className="vtd-ring" points={floorPts(6)} fill="rgba(242,192,107,.10)" stroke="#F2C06B" strokeWidth={4} strokeLinejoin="round" />}
        {isNew && (
          <>
            <g clipPath={`url(#vtd-floor-${room.slug})`}>
              <g transform="skewX(-30)">
                <rect className="vtd-shimmer" x={60} y={TILE_W / 2} width={90} height={TILE_H} fill={`url(#vtd-sh-${room.slug})`} />
              </g>
            </g>
            <NewRibbon placedAt={room.placedAt} now={now!} />
          </>
        )}
      </svg>
    </div>
  );
}

/** Floor diamond in the 256-px art box (room canvas scaled by 0.5), optionally inset. */
function floorPts(inset = 0): string {
  const s = TILE_W / 512;
  const t = [256 * s, 256 * s + inset];
  const r = [512 * s - inset * 2, 384 * s];
  const b = [256 * s, 512 * s - inset];
  const l = [inset * 2, 384 * s];
  return [t, r, b, l].map((p) => p.join(",")).join(" ");
}

/** A banner hung along the tile's front-left edge (parallel to the 2:1 floor edge). */
function NewRibbon({ placedAt, now }: { placedAt: string | null; now: number }) {
  // front-left floor edge runs from the left vertex (0,192) to the bottom vertex (128,256) in the 256 box
  const angle = (Math.atan2(64, 128) * 180) / Math.PI; // 26.57deg
  return (
    <g transform={`translate(14 204) rotate(${angle})`}>
      <g className="vtd-ribbon">
        <path d="M0 0 H86 L78 11 L86 22 H0 Z" fill="#F2C06B" stroke="#10151D" strokeWidth={2} strokeLinejoin="round" />
        <text x={8} y={16} fontSize={13} fontWeight={800} letterSpacing=".12em" fill="#10151D" fontFamily="var(--font-geist-sans), system-ui, sans-serif">
          NEW
        </text>
        <text x={45} y={15.5} fontSize={8.5} fontWeight={600} fill="#10151D" opacity={0.8} fontFamily="var(--font-geist-sans), system-ui, sans-serif">
          {shortAgo(placedAt, now)}
        </text>
      </g>
    </g>
  );
}

function shortAgo(iso: string | null, now: number): string {
  const a = ago(iso, now);
  return a === "just now" ? "today" : a.replace(" ago", "").replace("days", "d").replace(" min", "m").replace(" h", "h").replace("yesterday", "1 d");
}

export type { LiveRoom };

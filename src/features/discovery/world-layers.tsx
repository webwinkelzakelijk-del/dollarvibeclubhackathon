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

/** Room silhouette in 512-canvas units: floor diamond + props rising above it. */
const HIT_POLY: [number, number][] = [
  [0, 384],
  [28, 214],
  [256, 120],
  [484, 214],
  [512, 384],
  [256, 512],
];
function inPolygon(x: number, y: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Track which room the (mouse) pointer is over, via the host's screenToWorld + iso inverse. No DOM hit areas. */
function usePointerHover() {
  const { camera, rooms } = useWorld();
  useEffect(() => {
    const by = new Map(rooms.map((r) => [`${r.x},${r.y}`, r.slug]));
    const frontToBack = [...rooms].sort((a, b) => b.x + b.y - (a.x + a.y) || b.x - a.x);
    let raf = 0;
    let last: PointerEvent | null = null;
    const apply = () => {
      raf = 0;
      if (!last) return;
      const t = last.target as Element | null;
      // Ignore the pointer while it is over HUD / panels / profile UI (anything outside the world stage).
      if (t?.closest?.("[data-vt-ui],.vtd-hud,.vtd-tour,.vtd-panel,.vt-dock,[role=dialog],input,textarea")) {
        hoverStore.set(null);
        return;
      }
      const w = camera.screenToWorld(last.clientX, last.clientY);
      // Same idea as the host's hit test: front-most room whose floor + prop silhouette contains the point.
      let hit: string | null = null;
      for (const r of frontToBack) {
        const box = roomArtBox(r.x, r.y);
        const s = 512 / box.width;
        if (inPolygon((w.x - box.left) * s, (w.y - box.top) * s, HIT_POLY)) {
          hit = r.slug;
          break;
        }
      }
      if (!hit) {
        const c = worldToCell(w.x, w.y);
        hit = by.get(`${Math.floor(c.x)},${Math.floor(c.y)}`) ?? null;
      }
      hoverStore.set(hit);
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

export const brandOf = (r: LiveRoom | undefined) => r?.profile.brand?.primary ?? "#F2C06B";

/** Gradient that runs brand(A) -> soft light -> brand(B) along a walkway. */
function WalkGradient({ id, w, by }: { id: string; w: Walk; by: Map<string, LiveRoom> }) {
  const p0 = w.route.points[0];
  const p1 = w.route.points[w.route.points.length - 1];
  return (
    <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={p0.x} y1={p0.y} x2={p1.x === p0.x && p1.y === p0.y ? p0.x + 1 : p1.x} y2={p1.y}>
      <stop offset="0" stopColor={brandOf(by.get(w.a))} />
      <stop offset=".32" stopColor="#F4F1E9" />
      <stop offset=".68" stopColor="#F4F1E9" />
      <stop offset="1" stopColor={brandOf(by.get(w.b))} />
    </linearGradient>
  );
}

const gid = (w: Walk, k: string) => `vtd-${k}-${w.a}-${w.b}`.replace(/[^a-zA-Z0-9_-]/g, "_");

/**
 * GroundLayer: a soft halo under each walkway. Hosts that leave streets between plinths show it in the gaps;
 * the crisp lines + pulses live in the SkyLayer so they stay visible when plinths sit edge to edge.
 */
export function WalkwaysGround() {
  const model = useWalkways();
  const { rooms } = useWorld();
  usePointerHover();
  if (!model) return <DiscoveryStyles />;
  const by = new Map(rooms.map((r) => [r.slug, r]));
  const { left, top, width, height } = model.bounds;
  return (
    <>
      <DiscoveryStyles />
      <svg className="vtd" aria-hidden width={width} height={height} viewBox={`${left} ${top} ${width} ${height}`} style={{ position: "absolute", left, top, overflow: "visible", pointerEvents: "none" }}>
        <defs>
          {model.walks.map((w) => (
            <WalkGradient key={w.a + w.b} id={gid(w, "g")} w={w} by={by} />
          ))}
        </defs>
        <g className="vtd-net" fill="none" strokeLinecap="round" strokeLinejoin="round">
          {model.walks.map((w) => (
            <path key={w.a + w.b} d={w.route.d} stroke={`url(#${gid(w, "g")})`} strokeOpacity={0.18} strokeWidth={24} />
          ))}
        </g>
      </svg>
    </>
  );
}

/* --------------------------------- SkyLayer ---------------------------------- */

/** Over the rooms: the faint connection network, the active room's lit walkways with light pulses, and labels. */
export function WalkwaysSky() {
  const model = useWalkways();
  const { slug, why } = useActiveSlug();
  const { rooms, camera } = useWorld();
  const reduced = useReducedMotion();
  const [zoom, setZoom] = useState(() => camera.get().zoom || 1);
  useEffect(() => camera.onChange((c) => setZoom(c.zoom || 1)), [camera]);
  const data = useStore(matchesStore);
  if (!model) return null;
  const by = new Map(rooms.map((r) => [r.slug, r]));
  const mine: Match[] = slug ? data?.matches[slug] ?? [] : [];
  const active = slug ? model.walks.filter((w) => isMine(w, slug, data?.matches[slug])) : [];
  const activeKeys = new Set(active.map((w) => w.a + "|" + w.b));
  const { left, top, width, height } = model.bounds;
  const labelScale = Math.min(2.2, Math.max(0.7, 0.9 / zoom));
  const showLabels = Boolean(slug) && (why === "hover" || why === "entered");
  const ends = new Map<string, { x: number; y: number; c: string }>();
  for (const w of model.walks) {
    const p0 = w.route.points[0];
    const p1 = w.route.points[w.route.points.length - 1];
    ends.set(`${p0.x},${p0.y}`, { ...p0, c: brandOf(by.get(w.a)) });
    ends.set(`${p1.x},${p1.y}`, { ...p1, c: brandOf(by.get(w.b)) });
  }
  return (
    <div className="vtd" style={{ position: "absolute", left: 0, top: 0, pointerEvents: "none" }}>
      <DiscoveryStyles />
      <svg aria-hidden width={width} height={height} viewBox={`${left} ${top} ${width} ${height}`} style={{ position: "absolute", left, top, overflow: "visible" }}>
        <defs>
          {model.walks.map((w) => (
            <WalkGradient key={w.a + w.b} id={gid(w, "s")} w={w} by={by} />
          ))}
        </defs>
        {/* faint network, always on */}
        <g className="vtd-net" fill="none" strokeLinecap="round" strokeLinejoin="round" opacity={slug ? 0.45 : 1}>
          {model.walks
            .filter((w) => !activeKeys.has(w.a + "|" + w.b))
            .map((w) => (
              <path key={w.a + w.b} d={w.route.d} stroke={`url(#${gid(w, "s")})`} strokeOpacity={0.34} strokeWidth={2.5} />
            ))}
          {[...ends.values()].map((e) => (
            <circle key={`${e.x},${e.y}`} cx={e.x} cy={e.y} r={4.5} fill={e.c} opacity={0.8} />
          ))}
        </g>
        {/* the active room's recommended connections */}
        {active.map((w) => {
          const forward = w.a === slug;
          const dur = Math.max(2.2, w.route.length / 200);
          const p0 = w.route.points[0];
          const p1 = w.route.points[w.route.points.length - 1];
          return (
            <g key={`a-${w.a}|${w.b}`} fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path d={w.route.d} stroke={`url(#${gid(w, "s")})`} strokeOpacity={0.22} strokeWidth={16} />
              <path d={w.route.d} stroke={`url(#${gid(w, "s")})`} strokeOpacity={0.95} strokeWidth={3.5} />
              {!reduced && (
                <path d={w.route.d} stroke="#FFFFFF" strokeOpacity={0.8} strokeWidth={3.5} strokeDasharray="6 34" className="vtd-flow" style={forward ? undefined : { animationDirection: "reverse" }} />
              )}
              {!reduced &&
                [0, 0.5].map((off) => (
                  <circle key={off} r={6} fill="#FFFFFF" opacity={0.9}>
                    <animateMotion dur={`${dur}s`} begin={`${-off * dur}s`} repeatCount="indefinite" path={w.route.d} keyPoints={forward ? "0;1" : "1;0"} keyTimes="0;1" calcMode="linear" />
                  </circle>
                ))}
              {[
                { p: p0, c: brandOf(by.get(w.a)) },
                { p: p1, c: brandOf(by.get(w.b)) },
              ].map(({ p, c }, i) => (
                <g key={i}>
                  <circle className={reduced ? undefined : "vtd-node"} cx={p.x} cy={p.y} r={14} fill={c} opacity={0.3} />
                  <circle cx={p.x} cy={p.y} r={7} fill={c} stroke="#F4F1E9" strokeWidth={2} />
                </g>
              ))}
            </g>
          );
        })}
      </svg>
      {showLabels &&
        slug &&
        (() => {
          const me = by.get(slug);
          if (!me || !mine.length) return null;
          const t0 = cellTop(me.x, me.y);
          return (
            <>
              {mine.map((m) => {
                const o = by.get(m.slug);
                if (!o) return null;
                const t = cellTop(o.x, o.y);
                return (
                  <div key={`pill-${m.slug}`} className="vtd-label" style={{ left: t.x, top: t.y - 30, transform: `translate(-50%, -100%) scale(${labelScale})` }}>
                    <div className="vtd-pill">
                      <i style={{ background: brandOf(o) }} />
                      {o.profile.name}
                    </div>
                  </div>
                );
              })}
              <div className="vtd-label" style={{ left: t0.x, top: t0.y - 70, transform: `translate(-50%, -100%) scale(${labelScale})` }}>
                <div className="vtd-label-card" style={{ borderColor: brandOf(me) }}>
                  <b>Recommended connections · {me.profile.name}</b>
                  {mine.map((m) => {
                    const o = by.get(m.slug);
                    return (
                      <div key={m.slug} className="vtd-label-row">
                        <span style={{ color: o?.profile.brand?.primary ? undefined : undefined }}>{o?.profile.name}</span> {m.intro}
                      </div>
                    );
                  })}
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
  // The host renders TileOverlay inside a box already positioned at roomArtBox (and raised with the tower).
  const box = roomArtBox(room.x, room.y);
  return (
    <div className="vtd vtd-new" style={{ left: 0, top: 0, width: "100%", height: "100%" }} aria-hidden>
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
        {isMatch && <polygon className="vtd-ring" points={floorPts(5)} fill="none" stroke={brandOf(room)} strokeWidth={3} strokeLinejoin="round" style={{ filter: `drop-shadow(0 0 6px ${brandOf(room)})` }} />}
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

/** A small "New" tag fixed to the plinth's front-left edge (parallel to the 2:1 floor edge). */
function NewRibbon({ placedAt, now }: { placedAt: string | null; now: number }) {
  // front-left floor edge runs from the left vertex (0,192) to the bottom vertex (128,256) in the 256 box
  const angle = (Math.atan2(64, 128) * 180) / Math.PI; // 26.57deg
  return (
    <g transform={`translate(22 205) rotate(${angle})`}>
      <rect x={0} y={0} width={62} height={15} rx={7.5} fill="#10151D" fillOpacity={0.82} stroke="#F2C06B" strokeWidth={1.2} />
      <circle className="vtd-ring" cx={9} cy={7.5} r={2.6} fill="#F2C06B" />
      <text x={16} y={11} fontSize={9} fontWeight={700} letterSpacing=".08em" fill="#F4F1E9" fontFamily="var(--font-geist-sans), system-ui, sans-serif">
        NEW
        <tspan dx={4} fontWeight={500} fill="#F4F1E9" fillOpacity={0.65} letterSpacing="0">
          {shortAgo(placedAt, now)}
        </tspan>
      </text>
    </g>
  );
}

function shortAgo(iso: string | null, now: number): string {
  const a = ago(iso, now);
  return a === "just now" ? "today" : a.replace(" ago", "").replace("days", "d").replace(" min", "m").replace(" h", "h").replace("yesterday", "1 d");
}

export type { LiveRoom };

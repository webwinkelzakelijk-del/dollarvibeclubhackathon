"use client";
/**
 * Lane H walkways (SkyLayer), loaded lazily after first paint: routes are computed once per world change
 * (module-level memo), the faint network is ONE SVG path, and only the active room's <= 3 walkways get
 * gradients, a flowing dash and SMIL light pulses (paused when the tab is hidden / zoomed far out).
 */
import { useEffect, useMemo, useState } from "react";
import { useWorld } from "@/extensions/world-context";
import { cellTop, roomArtBox, worldToCell } from "@/lib/iso";
import type { LiveRoom } from "@/lib/rooms";
import { walkCss } from "./css-walk";
import { graphEdges, type Match } from "./match";
import { routeBetween, type Route } from "./routing";
import { ensureMatches, hoverStore, matchesStore, pausedStore, useReducedMotion, useStore } from "./store";
import { StyleTag } from "./styles";
import { brandOf, useActiveSlug } from "./tile";

type Walk = { a: string; b: string; score: number; intro: string; route: Route };
type Model = { walks: Walk[]; bounds: { left: number; top: number; width: number; height: number } };

const modelCache = new Map<string, Model>();
function cachedModel(key: string, build: () => Model): Model {
  const hit = modelCache.get(key);
  if (hit) return hit;
  const m = build();
  modelCache.clear();
  modelCache.set(key, m);
  return m;
}

/** Routed walkways for the current match graph; memoised module-wide so Ground + Sky share one computation. */
function useWalkways(): Model | null {
  const { rooms } = useWorld();
  const worldKey = useMemo(() => rooms.map((r) => `${r.slug}:${r.versionId}:${r.x},${r.y}`).sort().join("|"), [rooms]);
  useEffect(() => ensureMatches(worldKey), [worldKey]);
  const data = useStore(matchesStore);
  return useMemo(() => {
    if (!data || !rooms.length) return null;
    const key = `${worldKey}#${data.sig}#${data.source}#${Object.values(data.matches).flat().length}`;
    return cachedModel(key, () => {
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
    return model;
    });
  }, [data, rooms, worldKey]);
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
      // while dragging (panning) skip hit-testing entirely: nothing re-renders during a pan
      if (e.buttons) {
        if (hoverStore.get() !== null) hoverStore.set(null);
        return;
      }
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

/* --------------------------------- SkyLayer ---------------------------------- */

/** Over the rooms: the faint connection network, the active room's lit walkways with light pulses, and labels. */
export default function WalkwaysSky() {
  const model = useWalkways();
  usePointerHover();
  const paused = useStore(pausedStore);
  const { slug, why } = useActiveSlug();
  const { rooms, camera, daylight, quality = "high", enteredSlug } = useWorld();
  const reduced = useReducedMotion() || paused || quality === "low";
  // SMIL light pulses are the one non-CSS effect: high tier only
  const pulses = !reduced && quality === "high";
  const [zoom, setZoom] = useState(() => camera.get().zoom || 1);
  useEffect(() => camera.onChange((c) => setZoom(c.zoom || 1)), [camera]);
  const data = useStore(matchesStore);
  if (!model) return null;
  const by = new Map(rooms.map((r) => [r.slug, r]));
  const mine: Match[] = slug ? data?.matches[slug] ?? [] : [];
  const active = slug ? model.walks.filter((w) => isMine(w, slug, data?.matches[slug])) : [];
  const activeKeys = new Set(active.map((w) => w.a + "|" + w.b));
  const netD = model.walks
    .filter((w) => !activeKeys.has(w.a + "|" + w.b))
    .map((w) => w.route.d)
    .join(" ");
  const { left, top, width, height } = model.bounds;
  // labels and dots keep a constant on-screen size at every zoom level
  const labelScale = 0.95 / zoom;
  const px = (n: number) => n / zoom;
  // map-overview hover card only: inside a room it lands under the bottom HUD hint ("Tap the mainframe…")
  const showLabels = Boolean(slug) && why === "hover" && !enteredSlug;
  const ends = new Map<string, { x: number; y: number; c: string }>();
  for (const w of model.walks) {
    const p0 = w.route.points[0];
    const p1 = w.route.points[w.route.points.length - 1];
    ends.set(`${p0.x},${p0.y}`, { ...p0, c: brandOf(by.get(w.a)) });
    ends.set(`${p1.x},${p1.y}`, { ...p1, c: brandOf(by.get(w.b)) });
  }
  return (
    <div className="vtd" style={{ position: "absolute", left: 0, top: 0, pointerEvents: "none" }}>
      <StyleTag id="walk" css={walkCss} />
      <svg aria-hidden width={width} height={height} viewBox={`${left} ${top} ${width} ${height}`} style={{ position: "absolute", left, top, overflow: "visible" }}>
        <defs>
          {active.map((w) => (
            <WalkGradient key={w.a + w.b} id={gid(w, "s")} w={w} by={by} />
          ))}
        </defs>
        {/* faint network, always on: one path for every inactive walkway + brand-coloured end dots */}
        <g opacity={why === "tour" || why === "entered" ? 0 : slug ? 0.45 : 1} style={{ transition: "opacity .4s ease" }}>
          <path d={netD} fill="none" stroke={(daylight ?? 0) > 0.5 ? "#2A3442" : "#F4F1E9"} strokeOpacity={(daylight ?? 0) > 0.5 ? 0.4 : 0.32} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          {[...ends.values()].map((e) => (
            <circle key={`${e.x},${e.y}`} cx={e.x} cy={e.y} r={px(3)} fill={e.c} opacity={0.9} />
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
              {quality !== "low" && <path d={w.route.d} stroke={`url(#${gid(w, "s")})`} strokeOpacity={0.2} strokeWidth={8} vectorEffect="non-scaling-stroke" />}
              <path d={w.route.d} stroke={`url(#${gid(w, "s")})`} strokeOpacity={0.95} strokeWidth={2.6} vectorEffect="non-scaling-stroke" />
              {!reduced && (
                <path d={w.route.d} stroke="#FFFFFF" strokeOpacity={0.75} strokeWidth={px(2.5)} strokeDasharray="6 34" className="vtd-flow" style={forward ? undefined : { animationDirection: "reverse" }} />
              )}
              {pulses &&
                [0, 0.5].map((off) => (
                  <circle key={off} r={px(4)} fill="#FFFFFF" opacity={0.9}>
                    <animateMotion dur={`${dur}s`} begin={`${-off * dur}s`} repeatCount="indefinite" path={w.route.d} keyPoints={forward ? "0;1" : "1;0"} keyTimes="0;1" calcMode="linear" />
                  </circle>
                ))}
              {[
                { p: p0, c: brandOf(by.get(w.a)) },
                { p: p1, c: brandOf(by.get(w.b)) },
              ].map(({ p, c }, i) => (
                <g key={i}>
                  <circle className={reduced ? undefined : "vtd-node"} cx={p.x} cy={p.y} r={px(11)} fill={c} opacity={0.3} />
                  <circle cx={p.x} cy={p.y} r={px(5.5)} fill={c} stroke="#F4F1E9" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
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
            <div className="vtd-label vtd-label-below" style={{ left: t0.x, top: t0.y + 150, transform: `translate(-50%, 0) scale(${labelScale})` }}>
              <div className="vtd-label-card" style={{ borderColor: brandOf(me) }}>
                <b>Recommended connections</b>
                {mine.map((m) => {
                  const o = by.get(m.slug);
                  return (
                    <div key={m.slug} className="vtd-label-row">
                      <i style={{ background: brandOf(o) }} />
                      <span>{o?.profile.name}</span>
                      <em>{m.reasons[0] ?? ""}</em>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
    </div>
  );
}


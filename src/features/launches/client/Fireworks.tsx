"use client";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useWorld } from "@/extensions/world-context";
import { cellCenter, cellTop } from "@/lib/iso";
import { FIREWORKS_AFTER_START_MS, PALETTE } from "../types";
import { useLaunchEvents, useNow, usePreviews, useWorldLaunches } from "./store";
import { brandOf } from "./brand";

const WARM_WHITE = "#FFF4DC";
const MAX_SHELLS = 7;

type Spark = { dx: number; dy: number; dx2: number; a: number; a2: number; fall: number; c: string };
type Shell = { id: number; bx: number; by: number; rot: number; dur: number; delay: number; c1: string; sparks: Spark[]; crackles: { dx: number; dy: number }[] };

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];
let shellSeq = 0;

function makeShell(i: number, n: number, first: boolean, colors: string[]): Shell {
  // Elegant, brand-coloured: mostly the brand, a touch of warm white; willows in warm white.
  const kind = pick(["ring", "peony", "peony", "willow"] as const);
  const palette = [...colors, WARM_WHITE];
  const c1 = kind === "willow" ? WARM_WHITE : pick(colors);
  const c2 = pick(palette.filter((c) => c !== c1)) ?? WARM_WHITE;
  // Spread bursts across the sky above the tile so successive shells don't overlap.
  const lane = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
  const bx = lane * 170 + rand(-40, 40);
  const by = -rand(270, 430);
  const R = kind === "willow" ? rand(85, 115) : rand(105, 155);
  const count = kind === "ring" ? 16 : 13;
  const sparks: Spark[] = [];
  const twist = rand(0, Math.PI * 2);
  for (let k = 0; k < count; k++) {
    const ang = twist + (k / count) * Math.PI * 2 + (kind === "ring" ? 0 : rand(-0.18, 0.18));
    const r = kind === "ring" ? R : R * rand(0.55, 1);
    const dx = Math.cos(ang) * r;
    const dy = Math.sin(ang) * r;
    const deg = (ang * 180) / Math.PI + 90;
    sparks.push({
      dx,
      dy,
      dx2: dx * 1.12,
      a: deg,
      a2: kind === "willow" ? 180 : deg + (dx > 0 ? 25 : -25),
      fall: kind === "willow" ? rand(110, 150) : rand(35, 70),
      c: k % 5 === 0 ? c2 : c1,
    });
  }
  const crackles = Array.from({ length: kind === "willow" ? 4 : 2 }, () => {
    const a = rand(0, Math.PI * 2);
    const r = R * rand(0.6, 1.05);
    return { dx: Math.cos(a) * r, dy: Math.sin(a) * r + 30 };
  });
  return {
    id: ++shellSeq,
    bx,
    by,
    rot: (Math.atan2(bx, -by) * 180) / Math.PI,
    dur: rand(3.4, 4.4),
    delay: first ? i * 0.7 + rand(0, 0.3) : 0,
    c1,
    sparks,
    crackles,
  };
}

/** A self-looping CSS fireworks show anchored at a world-space point (the tile). Pure CSS motion; JS only re-rolls a shell between cycles. */
export function FireworksShow({ x, y, shells: n, colors }: { x: number; y: number; shells: number; colors: string[] }) {
  // Shell count is fixed per mount (the parent keys the show by its shell count).
  const [shells, setShells] = useState<Shell[]>(() => Array.from({ length: n }, (_, i) => makeShell(i, n, true, colors)));
  return (
    <div className="vtl-fw vtl-motion" style={{ left: x, top: y, "--vtl-brand": colors[0] } as CSSProperties} aria-hidden>
      <div className="vtl-ambient" />
      {shells.map((s, i) => (
        <div
          key={i}
          className="vtl-shell"
          style={
            {
              "--bx": `${s.bx}px`,
              "--by": `${s.by}px`,
              "--rot": `${s.rot}deg`,
              "--dur": `${s.dur}s`,
              "--delay": `${s.delay}s`,
              "--c1": s.c1,
            } as CSSProperties
          }
          onAnimationIteration={(e) => {
            if (e.target !== e.currentTarget) return;
            // Re-roll the shell for its next cycle; keep delay/duration so the running timeline does not jump.
            setShells((cur) => cur.map((c, j) => (j === i ? { ...makeShell(i, n, false, colors), delay: c.delay, dur: c.dur } : c)));
          }}
        >
          <div className="vtl-glow" />
          <div className="vtl-rocket" />
          <div className="vtl-burst">
            <div className="vtl-flash" />
            {s.sparks.map((p, k) => (
              <i
                key={k}
                className="vtl-spark"
                style={
                  {
                    "--dx": `${p.dx.toFixed(1)}px`,
                    "--dy": `${p.dy.toFixed(1)}px`,
                    "--dx2": `${p.dx2.toFixed(1)}px`,
                    "--a": `${p.a.toFixed(0)}deg`,
                    "--a2": `${p.a2.toFixed(0)}deg`,
                    "--fall": `${p.fall.toFixed(0)}px`,
                    "--c": p.c,
                  } as CSSProperties
                }
              />
            ))}
            {s.crackles.map((p, k) => (
              <i key={`c${k}`} className="vtl-crackle" style={{ "--dx": `${p.dx.toFixed(1)}px`, "--dy": `${p.dy.toFixed(1)}px` } as CSSProperties} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * SkyLayer: fireworks over every room whose launch just went live (first few minutes),
 * plus admin "preview" shows broadcast to every viewer. Everything is derived from timestamps.
 */
export function LaunchSky() {
  const world = useWorld();
  useLaunchEvents(world);
  const { launches } = useWorldLaunches();
  const previews = usePreviews();
  const coarse = useNow(60_000);
  const hot = launches.some((l) => {
    const s = Date.parse(l.startsAt);
    return !l.cancelled && coarse > s - 12 * 60_000 && coarse < s + FIREWORKS_AFTER_START_MS + 60_000;
  });
  const fine = useNow(hot || previews.length ? 1000 : 60_000);
  const now = hot || previews.length ? fine : coarse;

  // Toast when a launch goes live while the page is open.
  const phases = useRef(new Map<string, boolean>());
  useEffect(() => {
    if (!now) return;
    for (const l of launches) {
      if (l.cancelled) continue;
      const s = Date.parse(l.startsAt);
      const live = now >= s && now < s + l.durationMinutes * 60_000;
      const was = phases.current.get(l.id);
      if (was === false && live) world.toast(`${l.roomName} is live now: ${l.title}`, { tone: "celebrate", durationMs: 6000 });
      phases.current.set(l.id, live);
    }
  }, [now, launches, world]);

  const targets = useMemo(() => {
    const out: { key: string; x: number; y: number; colors: string[] }[] = [];
    const seen = new Set<string>();
    const add = (key: string, slug: string | null) => {
      const id = slug ?? "__plaza";
      if (seen.has(id)) return;
      if (slug) {
        const room = world.roomBySlug(slug);
        if (!room) return;
        const c = cellCenter(room.x, room.y);
        out.push({ key, x: c.x, y: c.y - 24, colors: brandOf(room).light });
      } else {
        const c = cellTop(1, 1); // centre of the 2x2 Tribe Center plaza
        out.push({ key, x: c.x, y: c.y, colors: [PALETTE.sign, PALETTE.screen] });
      }
      seen.add(id);
    };
    for (const p of previews) if (p.until > now) add(`p-${p.key}`, p.slug);
    for (const l of launches) {
      if (l.cancelled || !now) continue;
      const s = Date.parse(l.startsAt);
      if (now >= s && now < s + Math.min(FIREWORKS_AFTER_START_MS, l.durationMinutes * 60_000)) add(`l-${l.id}`, l.roomSlug);
    }
    return out;
  }, [previews, launches, now, world]);

  if (!targets.length) return null;
  const per = Math.max(2, Math.min(4, Math.floor(MAX_SHELLS / targets.length)));
  return (
    <>
      {targets.slice(0, 3).map((t) => (
        <FireworksShow key={`${t.key}-${per}`} x={t.x} y={t.y} shells={per} colors={t.colors} />
      ))}
    </>
  );
}

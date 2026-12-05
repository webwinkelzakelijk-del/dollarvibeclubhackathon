"use client";
import { useEffect, useMemo, useState } from "react";
import { useWorld } from "@/extensions/world-context";
import { cellTop, TILE_H, TILE_W } from "@/lib/iso";
import { PLAZA_CELLS } from "@/lib/room-template";
import { AVATAR_COLORS } from "./looks";
import { game, setUi, useGame } from "./store";
import s from "./game.module.css";

/** Tiny isometric overview: cells, you, other visitors, residents, the viewport. Click to pan. */
export function Minimap() {
  const world = useWorld();
  const open = useGame((u) => u.minimapOpen);
  const stamps = useGame((u) => u.stamps);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => setTick((t) => t + 1), 200);
    const off = world.camera.onChange(() => setTick((t) => t + 1));
    return () => {
      clearInterval(id);
      off();
    };
  }, [open, world.camera]);

  const cells = useMemo(() => {
    const out: Array<{ x: number; y: number; slug?: string; plaza?: boolean }> = PLAZA_CELLS.map(([x, y]) => ({ x, y, plaza: true }));
    for (const r of world.rooms) out.push({ x: r.x, y: r.y, slug: r.slug });
    return out;
  }, [world.rooms]);

  const bounds = useMemo(() => {
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const c of cells) {
      const t = cellTop(c.x, c.y);
      minX = Math.min(minX, t.x - TILE_W / 2);
      maxX = Math.max(maxX, t.x + TILE_W / 2);
      minY = Math.min(minY, t.y);
      maxY = Math.max(maxY, t.y + TILE_H);
    }
    const pad = TILE_W * 0.6;
    return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
  }, [cells]);

  if (!open)
    return (
      <button
        type="button"
        data-game-ui
        aria-label="Show minimap"
        onClick={() => setUi({ minimapOpen: true })}
        className="grid h-11 w-11 place-items-center rounded-2xl border border-[#F4F1E9]/15 bg-[#121a2c]/85 shadow-lg backdrop-blur-md"
      >
        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden>
          <path d="M12 3 L21 8 L12 13 L3 8 Z M3 12 L12 17 L21 12 M3 16 L12 21 L21 16" fill="none" stroke="#F4F1E9" strokeWidth="1.7" strokeLinejoin="round" />
        </svg>
      </button>
    );

  const { actors } = game().sim;
  let vp: { x: number; y: number; w: number; h: number } | null = null;
  try {
    const a = world.camera.screenToWorld(0, 0);
    const b = world.camera.screenToWorld(window.innerWidth, window.innerHeight);
    vp = { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
  } catch {}
  const W = 168;
  const H = Math.round((W * bounds.h) / bounds.w);
  const k = W / bounds.w;
  const dia = (x: number, y: number) => {
    const t = cellTop(x, y);
    return `${t.x},${t.y} ${t.x + TILE_W / 2},${t.y + TILE_H / 2} ${t.x},${t.y + TILE_H} ${t.x - TILE_W / 2},${t.y + TILE_H / 2}`;
  };
  const onClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const wx = bounds.x + ((e.clientX - r.left) / r.width) * bounds.w;
    const wy = bounds.y + ((e.clientY - r.top) / r.height) * bounds.h;
    world.camera.panTo(wx, wy, { animate: true });
  };
  const dotR = 7 / k;
  return (
    <div data-game-ui className="relative rounded-2xl border border-[#F4F1E9]/15 bg-[#121a2c]/85 p-2 shadow-lg backdrop-blur-md">
      <button
        type="button"
        aria-label="Hide minimap"
        onClick={() => setUi({ minimapOpen: false })}
        className="absolute right-1 top-1 z-10 grid h-6 w-6 place-items-center rounded-full text-sm text-[#b9c3cc] hover:bg-white/10"
      >
        ×
      </button>
      <svg
        width={W}
        height={H}
        viewBox={`${bounds.x} ${bounds.y} ${bounds.w} ${bounds.h}`}
        onClick={onClick}
        onPointerDown={(e) => e.stopPropagation()}
        style={{ cursor: "pointer", display: "block", maxWidth: "40vw", height: "auto" }}
        role="img"
        aria-label="Minimap: click to move the camera"
      >
        {cells.map((c) => (
          <polygon
            key={`${c.x},${c.y}`}
            points={dia(c.x, c.y)}
            fill={c.plaza ? "#E9DFC9" : c.slug && stamps[c.slug] ? "#3c5a5f" : "#2a3446"}
            stroke={c.plaza ? "#F2C06B" : "#566675"}
            strokeWidth={2 / k}
          />
        ))}
        {vp ? <rect x={vp.x} y={vp.y} width={vp.w} height={vp.h} fill="rgba(244,241,233,0.06)" stroke="#F4F1E9" strokeWidth={1.5 / k} rx={4 / k} /> : null}
        {[...actors.values()].map((a) => {
          const p = cellTop(a.x, a.y);
          if (a.kind === "me") return null;
          return a.kind === "npc" ? (
            <circle key={a.id} cx={p.x} cy={p.y} r={dotR * 0.8} fill="none" stroke="#b9c3cc" strokeWidth={1.4 / k} />
          ) : (
            <circle key={a.id} cx={p.x} cy={p.y} r={dotR} fill={AVATAR_COLORS[a.look.color]} stroke="#10151D" strokeWidth={1.2 / k} />
          );
        })}
        {(() => {
          const me = game().sim.me;
          const p = cellTop(me.x, me.y);
          return (
            <g>
              <circle className={s.meDot} cx={p.x} cy={p.y} r={dotR * 1.9} fill="#F2C06B" opacity="0.35" />
              <circle cx={p.x} cy={p.y} r={dotR * 1.15} fill="#F2C06B" stroke="#10151D" strokeWidth={1.6 / k} />
            </g>
          );
        })()}
      </svg>
    </div>
  );
}

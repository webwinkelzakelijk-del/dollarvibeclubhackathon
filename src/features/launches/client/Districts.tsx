"use client";
import { useMemo, type CSSProperties } from "react";
import { useWorld } from "@/extensions/world-context";
import { cellTop, TILE_H, TILE_W } from "@/lib/iso";
import type { DistrictDTO } from "../sponsor-types";
import { useLaunchEvents, useNow, useSponsors } from "./store";
import "../sponsors.css";

type Pt = { x: number; y: number };

function corners(x: number, y: number) {
  const t = cellTop(x, y);
  return {
    top: t,
    right: { x: t.x + TILE_W / 2, y: t.y + TILE_H / 2 },
    bottom: { x: t.x, y: t.y + TILE_H },
    left: { x: t.x - TILE_W / 2, y: t.y + TILE_H / 2 },
  };
}

/** Outer boundary segments of a set of cells (edges whose neighbour is outside the set). */
function boundary(cells: [number, number][]): [Pt, Pt][] {
  const set = new Set(cells.map(([x, y]) => `${x},${y}`));
  const has = (x: number, y: number) => set.has(`${x},${y}`);
  const segs: [Pt, Pt][] = [];
  for (const [x, y] of cells) {
    const c = corners(x, y);
    if (!has(x, y - 1)) segs.push([c.top, c.right]);
    if (!has(x + 1, y)) segs.push([c.right, c.bottom]);
    if (!has(x, y + 1)) segs.push([c.bottom, c.left]);
    if (!has(x - 1, y)) segs.push([c.left, c.top]);
  }
  return segs;
}

function District({ d }: { d: DistrictDTO }) {
  const color = d.sponsor?.brand ?? "#F2C06B";
  const geo = useMemo(() => {
    const segs = boundary(d.cells);
    const path = segs.map(([a, b]) => `M${a.x} ${a.y}L${b.x} ${b.y}`).join("");
    const fill = d.cells
      .map(([x, y]) => {
        const c = corners(x, y);
        return `M${c.top.x} ${c.top.y}L${c.right.x} ${c.right.y}L${c.bottom.x} ${c.bottom.y}L${c.left.x} ${c.left.y}Z`;
      })
      .join("");
    const xs = segs.flatMap(([a, b]) => [a.x, b.x]);
    const ys = segs.flatMap(([a, b]) => [a.y, b.y]);
    const box = { x0: Math.min(...xs) - 40, y0: Math.min(...ys) - 40, x1: Math.max(...xs) + 40, y1: Math.max(...ys) + 40 };
    // Label: painted on the ground along the front-left edge of the front-most row, facing the viewer.
    const maxY = Math.max(...d.cells.map((c) => c[1]));
    const row = d.cells.filter((c) => c[1] === maxY).sort((a, b) => a[0] - b[0]);
    const start = corners(row[0][0], maxY).left;
    return { path, fill, box, label: { x: start.x + 11, y: start.y + 12 } };
  }, [d.cells]);

  const { box } = geo;
  return (
    <>
      <svg
        className="vtl-district"
        style={{ left: box.x0, top: box.y0 }}
        width={box.x1 - box.x0}
        height={box.y1 - box.y0}
        viewBox={`${box.x0} ${box.y0} ${box.x1 - box.x0} ${box.y1 - box.y0}`}
        aria-hidden
      >
        <path d={geo.fill} fill={color} opacity={0.07} />
        {/* soft glow from stacked strokes (no CSS filter: cheap while panning) */}
        <g className="glow vtl-motion">
          <path d={geo.path} stroke={color} strokeWidth={18} strokeLinecap="round" opacity={0.08} fill="none" />
          <path d={geo.path} stroke={color} strokeWidth={9} strokeLinecap="round" opacity={0.16} fill="none" />
        </g>
        <path d={geo.path} stroke={color} strokeWidth={2} strokeLinecap="round" fill="none" opacity={0.9} />
      </svg>
      <div className="vtl-district-label" style={{ left: geo.label.x, top: geo.label.y, "--dc": color } as CSSProperties}>
        {/* matrix maps text onto the iso ground plane along the x-axis edge (2:1 slope) */}
        <div style={{ transform: "matrix(0.894, 0.447, -0.894, 0.447, 0, 0)" }}>
          <b>{d.name}</b>
          {d.sponsor && <span>presented by {d.sponsor.name}</span>}
        </div>
      </div>
    </>
  );
}

/** GroundLayer: sponsored districts as a light boundary + ground label, under the rooms. */
export default function DistrictsLayer() {
  const world = useWorld();
  useLaunchEvents(world);
  const { data } = useSponsors();
  const now = useNow(60_000);
  const active = (data?.districts ?? []).filter((d) => Date.parse(d.startsAt) <= now && (!d.endsAt || Date.parse(d.endsAt) > now));
  if (!active.length) return null;
  return (
    <>
      {active.map((d) => (
        <District key={d.id} d={d} />
      ))}
    </>
  );
}

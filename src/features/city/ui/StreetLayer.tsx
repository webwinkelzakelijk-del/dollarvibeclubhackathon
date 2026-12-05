"use client";
import { useEffect, useMemo, useRef } from "react";
import { useWorld } from "@/extensions/world-context";
import { cellTop } from "@/lib/iso";
import { layoutCity, type CityLayout } from "../city-map";
import { density, moveAlong, moveLoop, startMotionWatch } from "../motion";

/**
 * Streets, sidewalks, pocket parks, lots for lease, the waterfront and the island base — ONE <svg>
 * with ~25 batched paths whatever the city size. Plus a maglev loop on pylons over the water,
 * glowing ground gliders on the streets and hover-boats (Web Animations, density by quality tier).
 */
export function CityStreetLayer() {
  const world = useWorld();
  const cellsKey = world.rooms.map((r) => `${r.x},${r.y}`).join("|");
  const city = useMemo(() => layoutCity(world.rooms.map((r) => ({ x: r.x, y: r.y }))), [cellsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const p = city.paths;
  const loop = useMemo(() => maglevLoop(city), [city]);
  const { box } = city;
  return (
    <>
      <svg className="vtk-streets" style={{ left: box.left, top: box.top, width: box.width, height: box.height }} viewBox={`${box.left} ${box.top} ${box.width} ${box.height}`} aria-hidden="true">
        <path className="s-base-l" d={p.baseSideL} />
        <path className="s-base-r" d={p.baseSideR} />
        <path className="s-water" d={p.waterTop} />
        <path className="s-waves" d={p.waves} fill="none" strokeWidth="1.4" strokeLinecap="round" opacity=".55" />
        {/* maglev: pylons + track (elevated over the water, behind the buildings) */}
        <path className="s-pylon" d={loop.pylons} />
        <path className="s-rail-glow" d={loop.track} fill="none" strokeWidth="7" strokeLinejoin="round" />
        <path className="s-rail" d={loop.track} fill="none" strokeWidth="2.4" strokeLinejoin="round" />
        <path className="s-land-l" d={p.landSideL} />
        <path className="s-land-r" d={p.landSideR} />
        <path className="s-road" d={p.landTop} />
        <path className="s-plaza" d={p.plaza} />
        <path className="s-walk" d={p.sidewalks} />
        <path className="s-park" d={p.parks} />
        <path className="s-lot" d={p.lots} strokeWidth="1.6" strokeDasharray="7 6" />
        <path className="s-curb-glow" d={p.curbs} fill="none" strokeWidth="5" />
        <path className="s-curb" d={p.curbs} fill="none" strokeWidth="1.1" />
        <path className="s-lane" d={p.lanes} fill="none" strokeWidth="1.6" strokeDasharray="10 9" />
        <path className="s-cross" d={p.crossings} fill="none" strokeWidth="2.2" opacity=".75" />
        <path className="s-trunk" d={p.trunks} fill="none" strokeWidth="2" />
        <path className="s-tree-d" d={p.treesDark} />
        <path className="s-tree-l" d={p.treesLight} />
      </svg>
      <GroundMovers city={city} loop={loop.points} />
    </>
  );
}

function maglevLoop(city: CityLayout) {
  const { land } = city;
  const g = (x: number, y: number): [number, number] => {
    const p = cellTop(x, y);
    return [p.x, p.y];
  };
  const o = 0.6; // cells outside the land edge (over the water)
  const pts: [number, number][] = [g(land.x0 - o, land.y0 - o), g(land.x1 + 1 + o, land.y0 - o), g(land.x1 + 1 + o, land.y1 + 1 + o), g(land.x0 - o, land.y1 + 1 + o)];
  const Z = 26;
  const track = "M" + pts.map(([x, y]) => `${x.toFixed(1)},${(y - Z).toFixed(1)}`).join("L") + "Z";
  let pylons = "";
  const loop = [...pts, pts[0]];
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = loop[i];
    const [bx, by] = loop[i + 1];
    const n = Math.max(2, Math.round(Math.hypot(bx - ax, by - ay) / 150));
    for (let j = 0; j < n; j++) {
      const x = ax + ((bx - ax) * j) / n;
      const y = ay + ((by - ay) * j) / n;
      pylons += `M${(x - 2.5).toFixed(1)},${(y - Z).toFixed(1)}h5v${Z}h-5z`;
    }
  }
  return { points: pts, track, pylons, z: Z };
}

const BRAND_LIGHTS = ["#72C6BD", "#F2C06B", "#9BB7FF", "#FF8FA3", "#B7F08A"];

function GroundMovers({ city, loop }: { city: CityLayout; loop: [number, number][] }) {
  const world = useWorld();
  const quality = world.quality ?? "medium";
  const host = useRef<HTMLDivElement>(null);
  const k = density(quality);
  const nGliders = Math.round(Math.min(city.roads.length * 2, 40) * k);
  const nBoats = k === 0 ? 0 : k < 1 ? 2 : city.channels.length * 2;
  const train = k > 0;

  useEffect(() => startMotionWatch(world), [world]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const stops: (() => void)[] = [];
    const kids = Array.from(el.children) as HTMLElement[];
    let i = 0;
    for (let g = 0; g < nGliders; g++, i++) {
      const road = city.roads[g % city.roads.length];
      const node = kids[i];
      stops.push(moveAlong(node, road, { speed: 70 + (g % 5) * 12, z: 4, reverse: g % 2 === 1, inner: node.firstElementChild as HTMLElement }));
    }
    for (let b = 0; b < nBoats; b++, i++) {
      const ch = city.channels[b % city.channels.length];
      const node = kids[i];
      stops.push(moveAlong(node, ch, { speed: 22 + b * 3, reverse: b % 2 === 1, phase: (b * 0.37) % 1, inner: node.firstElementChild as HTMLElement }));
    }
    if (train) stops.push(moveLoop(kids[i], loop, { speed: 160, z: 31 }));
    return () => stops.forEach((s) => s());
  }, [city, loop, nGliders, nBoats, train]);

  return (
    <div className="vtk-movers" ref={host} aria-hidden="true">
      {Array.from({ length: nGliders }, (_, g) => (
        <div className="vtk-mover" key={`g${g}`}>
          <div>
            <div className="vtk-glider" style={{ ["--c" as string]: BRAND_LIGHTS[g % BRAND_LIGHTS.length] }} />
          </div>
        </div>
      ))}
      {Array.from({ length: nBoats }, (_, b) => (
        <div className="vtk-mover" key={`b${b}`}>
          <div>
            <div className="vtk-boat" />
          </div>
        </div>
      ))}
      {train && (
        <div className="vtk-mover">
          <div className="vtk-train" />
        </div>
      )}
    </div>
  );
}

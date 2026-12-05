"use client";
import { useEffect, useMemo, useRef } from "react";
import { useWorld } from "@/extensions/world-context";
import { layoutCity } from "../city-map";
import { density, moveAlong, startMotionWatch } from "../motion";

/**
 * Flying traffic: pods with light trails on sky lanes at three altitudes above the street grid,
 * plus delivery drones. Loaded lazily (SkyLayer is a dynamic chunk); none at quality "low".
 */
export function CitySkyTraffic() {
  const world = useWorld();
  const k = density(world.quality ?? "medium");
  const cellsKey = world.rooms.map((r) => `${r.x},${r.y}`).join("|");
  const city = useMemo(() => layoutCity(world.rooms.map((r) => ({ x: r.x, y: r.y }))), [cellsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const colours = useMemo(() => {
    const c = world.rooms.map((r) => r.profile.brand?.primary).filter(Boolean) as string[];
    return c.length ? c : ["#72C6BD", "#F2C06B"];
  }, [world.rooms]);
  const nPods = Math.round(Math.min(city.roads.length * 3, 48) * k);
  const nDrones = Math.round(8 * k);
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => startMotionWatch(world), [world]);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const kids = Array.from(el.children) as HTMLElement[];
    const stops: (() => void)[] = [];
    const ALT = [120, 175, 240];
    for (let i = 0; i < nPods; i++) {
      const road = city.roads[(i * 7) % city.roads.length];
      stops.push(moveAlong(kids[i], road, { speed: 150 + (i % 4) * 35, z: ALT[i % 3], reverse: i % 2 === 0, inner: kids[i].firstElementChild as HTMLElement }));
    }
    for (let d = 0; d < nDrones; d++) {
      const road = city.roads[(d * 5 + 3) % city.roads.length];
      stops.push(moveAlong(kids[nPods + d], road, { speed: 45 + d * 6, z: 70 + (d % 3) * 20, reverse: d % 2 === 1 }));
    }
    return () => stops.forEach((s) => s());
  }, [city, nPods, nDrones]);

  if (k === 0) return null;
  return (
    <div className="vtk-movers" ref={host} aria-hidden="true">
      {Array.from({ length: nPods }, (_, i) => (
        <div className="vtk-mover" key={`p${i}`}>
          <div>
            <div className="vtk-pod" style={{ ["--c" as string]: colours[i % colours.length] }} />
          </div>
        </div>
      ))}
      {Array.from({ length: nDrones }, (_, d) => (
        <div className="vtk-mover" key={`d${d}`}>
          <div className="vtk-drone" />
        </div>
      ))}
    </div>
  );
}

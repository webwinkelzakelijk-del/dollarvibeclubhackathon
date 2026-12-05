"use client";
/* eslint-disable react-hooks/refs, react-hooks/set-state-in-effect -- dev-only harness */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { WorldContext } from "@/extensions/world-context";
import type { CameraState, WorldApi } from "@/extensions/types";
import type { LiveRoom } from "@/lib/rooms";
import { cellCenter, depth, roomArtBox, worldToCell } from "@/lib/iso";
import { extension } from "@/extensions/city";

type Q = "low" | "medium" | "high";

export function CityHarness() {
  const [rooms, setRooms] = useState<LiveRoom[]>([]);
  const [cam, setCam] = useState<CameraState>({ x: 0, y: 160, zoom: 0.62 });
  const [day, setDay] = useState(0);
  const [quality, setQuality] = useState<Q>("high");
  const [hover, setHover] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [fps, setFps] = useState(0);
  const camRef = useRef(cam);
  camRef.current = cam;
  const camListeners = useRef(new Set<(c: CameraState) => void>());

  useEffect(() => {
    const sp = new URLSearchParams(location.search);
    setDay(sp.get("day") === "1" ? 1 : 0);
    if (sp.get("q")) setQuality(sp.get("q") as Q);
    if (sp.get("zoom")) setCam((c) => ({ ...c, zoom: Number(sp.get("zoom")) }));
    const n = Number(sp.get("n") || 0);
    fetch("/api/world")
      .then((r) => r.json())
      .then((w: { rooms: LiveRoom[] }) => setRooms(n > 0 ? synthetic(w.rooms, n) : w.rooms));
  }, []);

  // fps meter (rAF frame count per second)
  useEffect(() => {
    let frames = 0;
    let last = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      frames++;
      if (t - last >= 1000) {
        setFps(Math.round((frames * 1000) / (t - last)));
        (window as unknown as { __fps: number }).__fps = Math.round((frames * 1000) / (t - last));
        frames = 0;
        last = t;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const setCamera = useCallback((c: CameraState) => {
    setCam(c);
    camListeners.current.forEach((l) => l(c));
  }, []);

  const api = useMemo<WorldApi>(
    () => ({
      rooms,
      roomBySlug: (s) => rooms.find((r) => r.slug === s),
      viewer: null,
      refresh: async () => {},
      camera: {
        get: () => camRef.current,
        panTo: (x, y, o) => setCamera({ x, y, zoom: o?.zoom ?? camRef.current.zoom }),
        focusCell: (x, y, o) => {
          const c = cellCenter(x, y);
          setCamera({ x: c.x, y: c.y - 60, zoom: o?.zoom ?? 1.4 });
        },
        zoomTo: (z) => setCamera({ ...camRef.current, zoom: z }),
        onChange: (cb) => {
          camListeners.current.add(cb);
          return () => camListeners.current.delete(cb);
        },
        screenToWorld: (cx, cy) => ({ x: (cx - innerWidth / 2) / camRef.current.zoom + camRef.current.x, y: (cy - innerHeight / 2) / camRef.current.zoom + camRef.current.y }),
      },
      enteredSlug: null,
      profileSlug: null,
      enterRoom: (s) => setSelected(s),
      exitRoom: () => setSelected(null),
      openProfile: () => {},
      closeProfile: () => {},
      onWorldEvent: () => () => {},
      toast: () => {},
      highlight: () => {},
      daylight: day,
      quality,
    }),
    [rooms, setCamera, day, quality],
  );

  const drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const sorted = useMemo(() => [...rooms].sort((a, b) => depth(a.x, a.y) - depth(b.x, b.y)), [rooms]);
  const { StreetLayer, RoomExterior, SkyLayer } = extension;
  return (
    <WorldContext.Provider value={api}>
      <div
        className="vt-world"
        style={{ position: "fixed", inset: 0, overflow: "hidden", background: day ? "#f1ede4" : "#0b1018", touchAction: "none", ["--d" as string]: day }}
        onPointerDown={(e) => (drag.current = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y })}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d) setCamera({ x: d.cx - (e.clientX - d.x) / cam.zoom, y: d.cy - (e.clientY - d.y) / cam.zoom, zoom: cam.zoom });
          else {
            const w = api.camera.screenToWorld(e.clientX, e.clientY);
            const c = worldToCell(w.x, w.y);
            const r = rooms.find((r) => r.x === Math.floor(c.x) && r.y === Math.floor(c.y));
            setHover(r?.slug ?? null);
          }
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4 && hover) setSelected(hover === selected ? null : hover);
        }}
        onWheel={(e) => setCamera({ ...cam, zoom: Math.min(3, Math.max(0.15, cam.zoom * (e.deltaY < 0 ? 1.1 : 0.9))) })}
      >
        <div id="stage" style={{ position: "absolute", left: "50%", top: "50%", transform: `scale(${cam.zoom}) translate(${-cam.x}px, ${-cam.y}px)`, transformOrigin: "0 0", willChange: "transform" }}>
          {StreetLayer && <StreetLayer />}
          {RoomExterior &&
            sorted.map((r) => {
              const b = roomArtBox(r.x, r.y);
              return (
                <div key={r.id} style={{ position: "absolute", left: b.left, top: b.top, width: b.width, height: b.height }}>
                  <RoomExterior room={r} zoom={cam.zoom} hovered={hover === r.slug} selected={selected === r.slug} />
                </div>
              );
            })}
          {SkyLayer && <SkyLayer />}
        </div>
        <div style={{ position: "absolute", top: 10, left: 10, display: "flex", gap: 8, alignItems: "center", color: day ? "#1b2029" : "#f4f1e9", font: "600 13px system-ui", background: day ? "#fffc" : "#10151dcc", padding: "6px 10px", borderRadius: 10 }}>
          <b>/dev/city</b> {rooms.length} rooms · <span id="fps">{fps} fps</span> · zoom {cam.zoom.toFixed(2)}
          <button onClick={() => setDay((d) => (d ? 0 : 1))}>{day ? "night" : "day"}</button>
          <select value={quality} onChange={(e) => setQuality(e.target.value as Q)}>
            <option>low</option>
            <option>medium</option>
            <option>high</option>
          </select>
        </div>
      </div>
    </WorldContext.Provider>
  );
}

/** n synthetic rooms around the plaza, cycling the real profiles, random votes. */
function synthetic(seed: LiveRoom[], n: number): LiveRoom[] {
  const cells: [number, number][] = [];
  for (let x = -12; x <= 13; x++) for (let y = -12; y <= 13; y++) if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) cells.push([x, y]);
  cells.sort((a, b) => Math.hypot(a[0] - 0.5, a[1] - 0.5) - Math.hypot(b[0] - 0.5, b[1] - 0.5));
  return cells.slice(0, n).map(([x, y], i) => {
    const s = seed[i % seed.length];
    return { ...s, id: `syn-${i}`, slug: `${s.slug}-${i}`, x, y, netVotes: (i * 13) % 40 };
  });
}

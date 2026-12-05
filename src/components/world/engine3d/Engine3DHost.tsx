"use client";

import { useEffect, useRef } from "react";
import type { CameraController } from "../camera";
import type { LiveRoom } from "@/lib/rooms";
import type { CityModule, EngineApi, MallModule, Quality } from "./types";
import type { Engine } from "./shell";
import { takeEarly, type Early } from "./early";

/**
 * Mounts the three.js canvas UNDER the DOM world stage (pointer-events: none) and keeps it in sync
 * with the DOM camera, quality tier, daylight, rooms, focused/hovered room. three.js and the shell
 * are dynamically imported, so the 2D engine never downloads them.
 */
export default function Engine3DHost({
  camera,
  rooms,
  quality,
  daylight,
  focused,
  hovered,
  onApi,
  onFail,
  probe,
  onProbe,
  early,
  variant = "city",
}: {
  camera: CameraController;
  rooms: LiveRoom[];
  quality: Quality;
  daylight: number;
  focused: string | null;
  hovered: string | null;
  onApi: (api: EngineApi | null) => void;
  onFail: (reason: string) => void;
  /** run the 2 s fps probe after the first frame (default-engine devices only) */
  probe?: boolean;
  onProbe?: (fps: number) => void;
  /** engine started before hydration (engine3d/early.ts): adopt it instead of creating a new one */
  early?: Early | null;
  /** "mall" = ?engine=mall: hi-bit pixel mall (MALL-1's mountMall) */
  variant?: "city" | "mall";
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const latest = useRef({ rooms, quality, daylight, focused, hovered });
  useEffect(() => {
    latest.current = { rooms, quality, daylight, focused, hovered };
  });

  useEffect(() => {
    const adopt = early ? takeEarly() : null;
    const canvas = adopt ? adopt.canvas : canvasRef.current!;
    let disposed = false;
    let offCam = () => {};
    const onLost = (e: Event) => {
      e.preventDefault();
      onFail("WebGL context lost");
    };
    canvas.addEventListener("webglcontextlost", onLost);
    const size = () => {
      if (adopt) return { w: window.innerWidth, h: window.innerHeight };
      const r = canvas.parentElement!.getBoundingClientRect();
      return { w: Math.max(1, r.width), h: Math.max(1, r.height) };
    };
    const t0 = performance.now();
    (async () => {
      try {
        performance.mark("vt3d:host-effect");
        const L = latest.current;
        let engine: Engine;
        if (adopt) {
          engine = await adopt.engine;
          engine.setRooms(withSynthetic(L.rooms));
          adopt.provideRooms(L.rooms);
          engine.setQuality(L.quality);
          engine.setDaylight(L.daylight);
          performance.mark("vt3d:adopted");
        } else engine = await (async () => {
        const { createEngine } = await import("./shell");
        performance.mark("vt3d:shell-loaded");
        const { w, h } = size();
        return createEngine(canvas, {
          width: w,
          height: h,
          quality: L.quality,
          daylight: L.daylight,
          rooms: withSynthetic(L.rooms),
          loadCity: () => import("@/features/city3d") as Promise<CityModule>,
          variant,
          loadMall: () => import("@/features/mall") as unknown as Promise<MallModule>,
          onCityChange: () => {
            const e = engineRef.current;
            if (e) onApi({ pick: e.pick, buildingTopY: e.buildingTopY, construct: e.construct, setLevel: e.setLevel, version: Date.now() });
          },
        });
        })();
        performance.mark("vt3d:engine-created");
        if (disposed) return engine.dispose();
        engineRef.current = engine;
        const c = camera.getCamera();
        engine.setCamera(c.x, c.y, c.z);
        engine.renderNow();
        engine.setFocused(L.focused);
        offCam = camera.onCameraChange((s) => engine.setCamera(s.x, s.y, s.z));
        onApi({ pick: engine.pick, buildingTopY: engine.buildingTopY, construct: engine.construct, setLevel: engine.setLevel, version: Date.now() });
        // perf probes for tests: window.__vt3d
        (window as unknown as { __vt3d?: unknown }).__vt3d = { stats: engine.stats, mountMs: () => engine.stats.firstFrameAt - t0, ctx: engine.ctx };
        canvas.classList.add("is-ready");
        if (probe) {
          // fps probe: keep the loop busy for 2 s once the detailed city had a chance to start
          setTimeout(() => {
            if (disposed || document.hidden) return;
            const f0 = engine.stats.frames;
            const t1 = performance.now();
            engine.ctx.setAnimating(true);
            setTimeout(() => {
              engine.ctx.setAnimating(false);
              if (disposed || document.hidden) return;
              onProbe?.(((engine.stats.frames - f0) * 1000) / (performance.now() - t1));
            }, 2000);
          }, 1500);
        }
      } catch (e) {
        console.warn("[engine3d] failed to start", e);
        if (!disposed) onFail(e instanceof Error ? e.message : String(e));
      }
    })();
    const ro = new ResizeObserver(() => {
      const { w, h } = size();
      engineRef.current?.setSize(w, h);
    });
    ro.observe(adopt ? document.documentElement : canvas.parentElement!);
    return () => {
      disposed = true;
      offCam();
      ro.disconnect();
      canvas.removeEventListener("webglcontextlost", onLost);
      engineRef.current?.dispose();
      engineRef.current = null;
      if (adopt) adopt.dispose();
      onApi(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera]);

  useEffect(() => engineRef.current?.setQuality(quality), [quality]);
  useEffect(() => engineRef.current?.setDaylight(daylight), [daylight]);
  useEffect(() => engineRef.current?.setFocused(focused), [focused]);
  useEffect(() => engineRef.current?.setHovered(hovered), [hovered]);
  useEffect(() => {
    const e = engineRef.current;
    if (!e) return;
    e.setRooms(withSynthetic(rooms));
    onApi({ pick: e.pick, buildingTopY: e.buildingTopY, construct: e.construct, setLevel: e.setLevel, version: Date.now() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rooms]);

  // adopted early engine: its canvas lives outside React's tree (behind the transparent world)
  // (hidden by CSS when the early canvas is in use: html.vt-early3d)
  return <canvas ref={canvasRef} className={`vt-canvas3d${variant === "mall" ? " is-pixel" : ""}`} aria-hidden />;
}

/** `?rooms3d=100`: add synthetic buildings around the district (perf testing only; 3D scene only). */
function withSynthetic(rooms: LiveRoom[]): LiveRoom[] {
  if (typeof window === "undefined") return rooms;
  const n = Number(new URLSearchParams(window.location.search).get("rooms3d") ?? 0);
  if (!n || n <= rooms.length) return rooms;
  const taken = new Set(rooms.map((r) => `${r.x},${r.y}`));
  for (const [x, y] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ])
    taken.add(`${x},${y}`);
  const out = [...rooms];
  const colours = ["#38A3F1", "#22C55E", "#7C5CFF", "#F97316", "#E5322D", "#F2C06B", "#72C6BD", "#EC4899"];
  for (let ring = 1; out.length < n && ring < 40; ring++)
    for (let x = 1 - ring; x <= ring && out.length < n; x++)
      for (let y = 1 - ring; y <= ring && out.length < n; y++) {
        if (Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5)) < ring - 0.5) continue;
        const k = `${x},${y}`;
        if (taken.has(k)) continue;
        taken.add(k);
        const i = out.length;
        const base = rooms[i % Math.max(1, rooms.length)];
        if (!base) break;
        out.push({
          ...base,
          id: `synthetic-${i}`,
          slug: `synthetic-${i}`,
          x,
          y,
          netVotes: (i * 7) % 35,
          profile: {
            ...base.profile,
            name: `Synthetic ${i}`,
            brand: { primary: colours[i % colours.length] },
            building: { ...(base.profile as { building?: object }).building, floors: 1 + (i % 6) },
          } as LiveRoom["profile"],
        });
      }
  return out;
}

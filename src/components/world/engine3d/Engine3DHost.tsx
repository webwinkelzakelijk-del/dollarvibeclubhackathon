"use client";

import { useEffect, useRef } from "react";
import type { CameraController } from "../camera";
import type { LiveRoom } from "@/lib/rooms";
import type { CityModule, EngineApi, Quality } from "./types";
import type { Engine } from "./shell";
import type { Early } from "./early";
import { MIN_FPS } from "./mode";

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
  onGovern,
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
  /** final = second slow sample in a row (after the first one downgraded the tier) */
  onProbe?: (fps: number, final: boolean) => void;
  /** engine started before hydration (engine3d/early.ts): adopt it instead of creating a new one */
  early?: Early | null;
  /** T-8 fps governor (auto quality only): the tier it settled on, as the engine's quality */
  onGovern?: (q: Quality) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const latest = useRef({ rooms, quality, daylight, focused, hovered, onGovern });
  useEffect(() => {
    latest.current = { rooms, quality, daylight, focused, hovered, onGovern };
  });
  const govRef = useRef<import("@/features/terrace/perf/governor").Governor | null>(null);

  useEffect(() => {
    const adopt = early && !early.adopted ? early : null;
    if (adopt) adopt.adopted = true;
    const canvas = adopt ? adopt.canvas : canvasRef.current!;
    let disposed = false;
    let offCam = () => {};
    // a lost context is often transient (GPU reset, driver update, tab memory pressure): give the browser 3 s
    // to restore it (three.js re-initialises on restore) before falling back to 2D
    let lostTimer = 0;
    const onLost = (e: Event) => {
      e.preventDefault();
      console.warn("[engine3d] WebGL context lost; waiting for restore");
      clearTimeout(lostTimer);
      lostTimer = window.setTimeout(() => onFail("WebGL context lost (not restored in 3 s)"), 3000);
    };
    const onRestored = () => {
      clearTimeout(lostTimer);
      console.warn("[engine3d] WebGL context restored");
      engineRef.current?.renderNow();
    };
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);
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
        });
        })();
        performance.mark("vt3d:engine-created");
        if (disposed) return engine.dispose();
        engineRef.current = engine;
        const c = camera.getCamera();
        engine.setCamera(c.x, c.y, c.z);
        engine.renderNow();
        engine.setFocused(L.focused);
        const offCity = engine.onCityChange(() => {
          if (!disposed) onApi(apiOf(engine));
        });
        const offCam0 = camera.onCameraChange((s) => engine.setCamera(s.x, s.y, s.z));
        offCam = () => {
          offCam0();
          offCity();
        };
        onApi(apiOf(engine));
        // T-8: fps governor with hysteresis (drops / raises the tier from full-rate frames only)
        void Promise.all([import("@/features/terrace/perf/governor"), import("@/features/terrace/perf/tiers")]).then(([{ createGovernor }, T]) => {
          if (disposed) return;
          const dev = T.detectTier();
          const q = latest.current.quality;
          const start: import("@/features/terrace/perf/tiers").Tier = T.TIERS[dev.tier].quality === q ? dev.tier : q;
          const maxTier = T.TIER_ORDER.indexOf(dev.tier) > T.TIER_ORDER.indexOf(start) ? dev.tier : start;
          const gov = createGovernor({
            start,
            max: maxTier,
            onTier: (t, why) => {
              console.info(`[engine3d] governor: ${t} (${why})`);
              if (!new URLSearchParams(window.location.search).has("ambient")) engine.stats.ambientFps = T.TIERS[t].ambientFps || 30;
              T.setActiveTier(t);
              const { w, h } = size();
              engine.setSize(w, h); // re-applies the tier's DPR cap
              latest.current.onGovern?.(T.qualityOf(t));
            },
          });
          govRef.current = gov;
          const off = engine.onDrawn((t, full) => latest.current.onGovern && gov.frame(t, full));
          const prevOff = offCam;
          offCam = () => {
            prevOff();
            off();
            gov.dispose();
            govRef.current = null;
          };
          (window as unknown as { __vt3dGov?: unknown }).__vt3dGov = gov;
        });
        // perf probes for tests: window.__vt3d
        (window as unknown as { __vt3d?: unknown }).__vt3d = { stats: engine.stats, mountMs: () => engine.stats.firstFrameAt - t0, ctx: engine.ctx };
        canvas.classList.add("is-ready");
        if (probe) {
          // fps probe: only once the DETAILED city is in and settled (the upgrade itself - glb parse, shader
          // compile, sign textures - stalls a few frames and must not count), 2 s of continuous rendering.
          // A slow first sample downgrades the tier; only a second slow sample after that falls back to 2D.
          const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
          const sample = async () => {
            engine.ctx.setAnimating(true);
            await wait(300); // let the loop spin up
            const f0 = engine.stats.frames;
            const t1 = performance.now();
            await wait(2000);
            engine.ctx.setAnimating(false);
            return ((engine.stats.frames - f0) * 1000) / (performance.now() - t1);
          };
          void (async () => {
            const t0p = performance.now();
            while (!disposed && !engine.isDetailed() && performance.now() - t0p < 20000) await wait(250);
            await wait(1500);
            for (let i = 0; i < 2; i++) {
              while (!disposed && document.hidden) await wait(500);
              if (disposed) return;
              const fps = await sample();
              if (disposed || document.hidden) return;
              (window as unknown as { __vt3dProbe?: number[] }).__vt3dProbe = [...((window as unknown as { __vt3dProbe?: number[] }).__vt3dProbe ?? []), Math.round(fps)];
              if (fps >= MIN_FPS) return;
              onProbe?.(fps, i === 1);
              await wait(1200); // the downgraded tier takes effect
            }
          })();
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
      canvas.removeEventListener("webglcontextrestored", onRestored);
      clearTimeout(lostTimer);
      engineRef.current?.dispose();
      engineRef.current = null;
      if (adopt) adopt.dispose();
      onApi(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera]);

  useEffect(() => {
    engineRef.current?.setQuality(quality);
    const g = govRef.current;
    if (g && g.tier !== quality && !(quality === "low" && g.tier === "potato") && !(quality === "high" && g.tier === "ultra")) g.setTier(quality);
  }, [quality]);
  useEffect(() => engineRef.current?.setDaylight(daylight), [daylight]);
  useEffect(() => engineRef.current?.setFocused(focused), [focused]);
  useEffect(() => engineRef.current?.setHovered(hovered), [hovered]);
  useEffect(() => {
    const e = engineRef.current;
    if (!e) return;
    e.setRooms(withSynthetic(rooms));
    onApi(apiOf(e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rooms]);

  // adopted early engine: its canvas lives outside React's tree (behind the transparent world)
  // (hidden by CSS when the early canvas is in use: html.vt-early3d)
  return <canvas ref={canvasRef} className="vt-canvas3d" aria-hidden />;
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

/** What the World host sees of the engine (anchors only when the city places units away from their cells). */
function apiOf(e: Engine): EngineApi {
  return {
    pick: e.pick,
    click: e.click,
    buildingTopY: e.buildingTopY,
    construct: e.construct,
    anchorOf: e.hasAnchors() ? e.anchorOf : undefined,
    bounds: e.hasAnchors() ? e.bounds : undefined,
    frame: e.hasAnchors() ? e.frame : undefined,
    storeView: e.hasAnchors() ? e.storeView : undefined,
    pushIn: e.hasAnchors() ? e.pushIn : undefined,
    doorHover: e.hasAnchors() ? e.doorHover : undefined,
    doorPulse: e.hasAnchors() ? e.doorPulse : undefined,
    entrance: e.entrance() ?? undefined,
    version: Date.now(),
  };
}

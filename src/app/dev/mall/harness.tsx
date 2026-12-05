"use client";
/* eslint-disable react-hooks/set-state-in-effect -- dev-only harness */
import { useEffect, useRef, useState } from "react";
import type { LiveRoom } from "@/lib/rooms";
import type { MallHandle } from "@/features/mall/render";
import { PALETTE } from "@/features/mall/pixel/palette";
import { MALL_LEVELS, levelCameraOffsetPx, levelY } from "@/lib/mall";

type Q = "low" | "medium" | "high";

export function MallHarness() {
  const host = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const api = useRef<MallHandle | null>(null);
  const [day, setDay] = useState(0);
  const [q, setQ] = useState<Q>("high");
  const [level, setLevel] = useState<number | null>(null);
  const [info, setInfo] = useState({ fps: 0, rooms: 0, low: "", hover: "" });

  useEffect(() => {
    const sp = new URLSearchParams(location.search);
    const d0 = sp.get("day") === "1" ? 1 : 0;
    const q0 = (sp.get("q") as Q) || "high";
    const l0 = sp.get("level") !== null ? Number(sp.get("level")) : null;
    setDay(d0);
    setQ(q0);
    setLevel(l0);
    let dead = false;
    let cleanup = () => {};
    (async () => {
      const [THREE, { mountMall }, world] = await Promise.all([import("three"), import("@/features/mall/render"), fetch("/api/world").then((r) => r.json() as Promise<{ rooms: LiveRoom[] }>)]);
      if (dead || !host.current || !canvasRef.current) return;
      const n = Number(sp.get("n") || 0);
      const rooms = n > 0 ? synthetic(world.rooms, n) : world.rooms;
      const canvas = canvasRef.current;
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
      let dirty = true;
      const mall = await mountMall({ renderer, requestRender: () => (dirty = true) }, rooms, { daylight: d0, quality: q0, sponsored: ["breezedeploy", "tommyyipxyz"], level: l0 });
      api.current = mall;
      (window as unknown as { __mall: MallHandle }).__mall = mall;
      const cam = { x: 0, y: 40 + (l0 !== null ? levelCameraOffsetPx(l0) : 0), zoom: Number(sp.get("zoom") || 1.05) };
      const fit = () => {
        const r = mall.resize(host.current!.clientWidth, host.current!.clientHeight, window.devicePixelRatio || 1);
        canvas.style.width = `${r.cssWidth}px`;
        canvas.style.height = `${r.cssHeight}px`;
        mall.setCamera(cam.x, cam.y, cam.zoom, l0 !== null ? levelY(l0) : 0);
        setInfo((i) => ({ ...i, low: `${r.lowW}x${r.lowH} ×${r.scale}` }));
      };
      fit();
      setInfo((i) => ({ ...i, rooms: rooms.length }));
      let frames = 0;
      let t0 = performance.now();
      let raf = 0;
      const loop = () => {
        const now = performance.now();
        raf = requestAnimationFrame(loop);
        if (dirty) {
          mall.render();
          dirty = false;
          frames++;
          (window as unknown as { __frames: number }).__frames = ((window as unknown as { __frames?: number }).__frames ?? 0) + 1;
        }
        if (now - t0 > 1000) {
          setInfo((i) => ({ ...i, fps: Math.round((frames * 1000) / (now - t0)) }));
          frames = 0;
          t0 = now;
        }
      };
      raf = requestAnimationFrame(loop);
      (window as unknown as { __ready: boolean }).__ready = true;
      let drag: { x: number; y: number; cx: number; cy: number } | null = null;
      const el = host.current;
      const ndcOf = (e: PointerEvent) => {
        const r = canvas.getBoundingClientRect();
        return [((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1] as const;
      };
      const down = (e: PointerEvent) => (drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y });
      const move = (e: PointerEvent) => {
        if (drag) {
          cam.x = drag.cx - (e.clientX - drag.x) / cam.zoom;
          cam.y = drag.cy - (e.clientY - drag.y) / cam.zoom;
          mall.setCamera(cam.x, cam.y, cam.zoom);
        } else {
          const [x, y] = ndcOf(e);
          const s = mall.pick(x, y);
          mall.hover(s);
          setInfo((i) => (i.hover === (s ?? "") ? i : { ...i, hover: s ?? "" }));
        }
      };
      const up = () => (drag = null);
      const wheel = (e: WheelEvent) => {
        cam.zoom = Math.min(4, Math.max(0.3, cam.zoom * (e.deltaY < 0 ? 1.1 : 0.9)));
        mall.setCamera(cam.x, cam.y, cam.zoom);
      };
      el.addEventListener("pointerdown", down);
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      el.addEventListener("wheel", wheel, { passive: true });
      window.addEventListener("resize", fit);
      cleanup = () => {
        cancelAnimationFrame(raf);
        el.removeEventListener("pointerdown", down);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        el.removeEventListener("wheel", wheel);
        window.removeEventListener("resize", fit);
        mall.dispose();
        renderer.dispose();
      };
    })();
    return () => {
      dead = true;
      cleanup();
    };
  }, []);

  return (
    <div style={{ position: "fixed", inset: 0, background: "#10151D", overflow: "hidden" }}>
      <div ref={host} style={{ position: "absolute", inset: 0, touchAction: "none", overflow: "hidden" }}>
        <canvas ref={canvasRef} style={{ position: "absolute", left: 0, top: 0, imageRendering: "pixelated" }} />
      </div>
      <div style={{ position: "absolute", left: 8, top: 8, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", font: "600 12px system-ui", color: "#F4F1E9", background: "#10151DCC", padding: "6px 8px", borderRadius: 8, maxWidth: "calc(100vw - 16px)" }}>
        <b>/dev/mall</b> {info.rooms} rooms · <span id="fps">{info.fps} fps</span> · {info.low} {info.hover && `· ${info.hover}`}
        <button onClick={() => { const d = day ? 0 : 1; setDay(d); api.current?.setDaylight(d); }}>{day ? "night" : "day"}</button>
        <select value={q} onChange={(e) => { const v = e.target.value as Q; setQ(v); api.current?.setQuality(v); }}>
          <option>low</option>
          <option>medium</option>
          <option>high</option>
        </select>
        {[{ label: "All", floor: null as number | null }, ...MALL_LEVELS.map((l) => ({ label: l.label, floor: l.floor as number | null }))].map((l) => (
          <button key={l.label} aria-pressed={level === l.floor} style={{ fontWeight: level === l.floor ? 800 : 400 }} onClick={() => { setLevel(l.floor); api.current?.setLevel(l.floor); }}>
            {l.label}
          </button>
        ))}
      </div>
      <div style={{ position: "absolute", left: 8, bottom: 8, display: "flex", height: 10 }} aria-label="palette">
        {PALETTE.map((c) => (
          <i key={c} style={{ width: 10, height: 10, background: c, display: "block" }} />
        ))}
      </div>
    </div>
  );
}

function synthetic(seed: LiveRoom[], n: number): LiveRoom[] {
  const cells: [number, number][] = [];
  for (let x = -5; x <= 6; x++) for (let y = -5; y <= 6; y++) if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) cells.push([x, y]);
  const ring = (c: [number, number]) => Math.max(c[0] < 0 ? -c[0] : c[0] > 1 ? c[0] - 1 : 0, c[1] < 0 ? -c[1] : c[1] > 1 ? c[1] - 1 : 0);
  cells.sort((a, b) => ring(a) - ring(b) || a[0] - b[0] || a[1] - b[1]);
  const used = new Set(seed.map((r) => `${r.x},${r.y}`));
  const extra = cells.filter((c) => !used.has(c.join(","))).slice(0, Math.max(0, n - seed.length));
  return [...seed, ...extra.map(([x, y], i) => { const s = seed[i % seed.length]; return { ...s, id: `syn-${i}`, slug: `${s.slug}-${i}`, x, y, netVotes: (i * 13) % 45 }; })];
}

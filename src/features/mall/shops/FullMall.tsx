"use client";
import { useEffect, useRef } from "react";
import type { LiveRoom } from "@/lib/rooms";

/** MALL-2 integration check: MALL-1's real mall (shell + hi-bit pipeline) with MALL-2's units registered. */
export function FullMall() {
  const host = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let dead = false;
    let raf = 0;
    let cleanup = () => {};
    (async () => {
      const [THREE, { mountMall }, world] = await Promise.all([import("three"), import("@/features/mall/render"), fetch("/api/world").then((r) => r.json() as Promise<{ rooms: LiveRoom[] }>), import("./register")]);
      if (dead || !host.current || !canvasRef.current) return;
      const sp = new URLSearchParams(location.search);
      const canvas = canvasRef.current;
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
      let dirty = true;
      const daylight = Number(sp.get("day") ?? 0);
      const mall = await mountMall({ renderer, requestRender: () => (dirty = true) }, world.rooms, { daylight, quality: "high", sponsored: ["breezedeploy", "tommyyipxyz"], level: null });
      const cam = { x: Number(sp.get("x") ?? 0), y: Number(sp.get("y") ?? 40), zoom: Number(sp.get("zoom") ?? 1.05) };
      const fit = () => {
        const r = mall.resize(host.current!.clientWidth, host.current!.clientHeight, window.devicePixelRatio || 1);
        canvas.style.width = `${r.cssWidth}px`;
        canvas.style.height = `${r.cssHeight}px`;
        mall.setCamera(cam.x, cam.y, cam.zoom, 0);
        dirty = true;
      };
      fit();
      (window as unknown as { __fullMall: unknown }).__fullMall = mall;
      const loop = () => {
        raf = requestAnimationFrame(loop);
        if (dirty) {
          mall.render();
          dirty = false;
          (window as unknown as { __frames: number }).__frames = ((window as unknown as { __frames?: number }).__frames ?? 0) + 1;
        }
      };
      raf = requestAnimationFrame(loop);
      window.addEventListener("resize", fit);
      cleanup = () => {
        window.removeEventListener("resize", fit);
        mall.dispose?.();
        renderer.dispose();
      };
    })();
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      cleanup();
    };
  }, []);
  return (
    <div ref={host} style={{ position: "fixed", inset: 0, background: "#10151D", display: "grid", placeItems: "center" }}>
      <canvas ref={canvasRef} style={{ imageRendering: "pixelated" }} />
    </div>
  );
}

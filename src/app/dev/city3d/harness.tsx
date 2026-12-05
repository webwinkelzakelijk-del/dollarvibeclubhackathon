"use client";
/* eslint-disable react-hooks/set-state-in-effect -- dev-only harness */
import { useEffect, useRef, useState } from "react";
import type { LiveRoom } from "@/lib/rooms";
import type { CityHandle } from "@/features/city3d";

type Q = "low" | "medium" | "high";

/**
 * Minimal stand-in for Lane C's engine=3d shell: renderer + ortho camera aligned with the DOM
 * stage via orthoForDomCamera, on-demand rendering, pan/zoom, picking. three is dynamically imported.
 */
export function City3dHarness() {
  const host = useRef<HTMLDivElement>(null);
  const [info, setInfo] = useState({ rooms: 0, fps: 0, calls: 0, tris: 0, ms: 0, picked: "" });
  const [day, setDay] = useState(0);
  const [q, setQ] = useState<Q>("high");
  const api = useRef<{ city: CityHandle; setDay: (d: number) => void; setQ: (q: Q) => void } | null>(null);

  useEffect(() => {
    const sp = new URLSearchParams(location.search);
    const d0 = sp.get("day") === "1" ? 1 : 0;
    const q0 = (sp.get("q") as Q) || "high";
    setDay(d0);
    setQ(q0);
    let disposed = false;
    let cleanup = () => {};
    const t0 = performance.now();
    (async () => {
      const [THREE, { orthoForDomCamera }, { mountCity }, world] = await Promise.all([
        import("three"),
        import("@/lib/city3d"),
        import("@/features/city3d"),
        fetch("/api/world").then((r) => r.json() as Promise<{ rooms: LiveRoom[] }>),
      ]);
      if (disposed || !host.current) return;
      const n = Number(sp.get("n") || 0);
      let rooms = n > 0 ? synthetic(world.rooms, n) : world.rooms;
      if (sp.get("space") === "1") rooms = withDemoSpaces(rooms);
      const el = host.current;
      const dpr = Math.min(window.devicePixelRatio, q0 === "high" ? 2 : q0 === "medium" ? 1.25 : 1);
      const renderer = new THREE.WebGLRenderer({ antialias: q0 !== "low", powerPreference: "high-performance" });
      renderer.setPixelRatio(dpr);
      renderer.setSize(el.clientWidth, el.clientHeight);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      el.appendChild(renderer.domElement);
      const scene = new THREE.Scene();
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
      (window as unknown as { __scene: unknown }).__scene = scene;
      const cam = { x: Number(sp.get("cx") || 0), y: Number(sp.get("cy") || 160), zoom: Number(sp.get("zoom") || 0.62) };
      const applyCam = () => {
        const o = orthoForDomCamera(cam.x, cam.y, cam.zoom, el.clientWidth, el.clientHeight);
        camera.left = o.left;
        camera.right = o.right;
        camera.top = o.top;
        camera.bottom = o.bottom;
        camera.near = o.near;
        camera.far = o.far;
        camera.position.set(o.position.x, o.position.y, o.position.z);
        camera.lookAt(o.target.x, o.target.y, o.target.z);
        camera.updateProjectionMatrix();
      };
      applyCam();
      const bg = (d: number) => scene.background = new THREE.Color(d > 0.5 ? "#e9edf1" : "#070b12");
      bg(d0);

      // on-demand render loop
      let dirty = true;
      let animating = false;
      const frameCbs = new Set<(dt: number, t: number) => void>();
      let last = performance.now();
      let frames = 0;
      let fpsT = performance.now();
      let raf = 0;
      const loop = (now: number) => {
        raf = requestAnimationFrame(loop);
        const dt = (now - last) / 1000;
        last = now;
        if (animating) frameCbs.forEach((cb) => cb(dt, now / 1000));
        if (dirty || animating) {
          renderer.render(scene, camera);
          dirty = false;
          frames++;
          const w = window as unknown as { __frames?: number; __calls?: number };
          w.__frames = (w.__frames ?? 0) + 1;
          w.__calls = renderer.info.render.calls;
        }
        if (now - fpsT > 1000) {
          const fps = Math.round((frames * 1000) / (now - fpsT));
          (window as unknown as { __fps: number }).__fps = fps;
          setInfo((i) => ({ ...i, fps, calls: renderer.info.render.calls, tris: renderer.info.render.triangles }));
          frames = 0;
          fpsT = now;
        }
      };
      raf = requestAnimationFrame(loop);
      const ctx = {
        scene,
        camera,
        renderer,
        quality: q0,
        daylight: d0,
        requestRender: () => (dirty = true),
        setAnimating: (on: boolean) => (animating = on),
        onFrame: (cb: (dt: number, t: number) => void) => {
          frameCbs.add(cb);
          return () => frameCbs.delete(cb);
        },
      };
      const city = await mountCity(ctx, rooms, { daylight: d0, quality: q0, kit: sp.get("kit") !== "0" });
      const ms = Math.round(performance.now() - t0);
      (window as unknown as { __firstFrameMs: number }).__firstFrameMs = ms;
      setInfo((i) => ({ ...i, rooms: rooms.length, ms }));
      api.current = { city, setDay: (d) => (bg(d), city.setDaylight(d)), setQ: (qq) => city.setQuality(qq) };
      (window as unknown as { __city: unknown }).__city = city;
      // ?build=1: a new neighbour moves in 1.5 s after mount (live construction demo)
      if (sp.get("build") === "1") {
        setTimeout(() => {
          const used = new Set(rooms.map((r) => `${r.x},${r.y}`));
          const cell = [[2, -1], [-1, 2], [3, 0], [0, 3], [3, 1]].find(([x, y]) => !used.has(`${x},${y}`)) ?? [4, 4];
          const src = rooms[0];
          const nr = { ...src, id: "new-room", slug: "new-neighbour", x: cell[0], y: cell[1], netVotes: 25, profile: { ...src.profile, name: "Lumen Labs", brand: { primary: "#FF3DA5", accent: "#FFE1F2" }, building: { style: "glass-tower" as const, floors: 5, rooftop: "antenna" as const, logoOnFacade: false, signText: "LUMEN LABS" } } };
          rooms = [...rooms, nr];
          city.update(rooms);
          (window as unknown as { __builtAt: number }).__builtAt = performance.now();
        }, 1500);
      }

      // pan / zoom / pick
      let drag: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;
      const down = (e: PointerEvent) => (drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false });
      const move = (e: PointerEvent) => {
        if (!drag) return;
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 3) drag.moved = true;
        cam.x = drag.cx - (e.clientX - drag.x) / cam.zoom;
        cam.y = drag.cy - (e.clientY - drag.y) / cam.zoom;
        applyCam();
        dirty = true;
      };
      const up = (e: PointerEvent) => {
        if (drag && !drag.moved) {
          const r = el.getBoundingClientRect();
          const slug = city.pick(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
          if (slug) city.focus(slug);
          else city.unfocus();
          setInfo((i) => ({ ...i, picked: slug ?? "" }));
        }
        drag = null;
      };
      const wheel = (e: WheelEvent) => {
        cam.zoom = Math.min(3, Math.max(0.15, cam.zoom * (e.deltaY < 0 ? 1.1 : 0.9)));
        applyCam();
        dirty = true;
      };
      const resize = () => {
        renderer.setSize(el.clientWidth, el.clientHeight);
        applyCam();
        dirty = true;
      };
      el.addEventListener("pointerdown", down);
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      el.addEventListener("wheel", wheel, { passive: true });
      window.addEventListener("resize", resize);
      cleanup = () => {
        cancelAnimationFrame(raf);
        el.removeEventListener("pointerdown", down);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        el.removeEventListener("wheel", wheel);
        window.removeEventListener("resize", resize);
        city.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    })();
    return () => {
      disposed = true;
      cleanup();
    };
  }, []);

  return (
    <div style={{ position: "fixed", inset: 0, background: day ? "#e9edf1" : "#070b12" }}>
      <div ref={host} style={{ position: "absolute", inset: 0, touchAction: "none" }} />
      <div style={{ position: "absolute", left: 10, top: 10, display: "flex", gap: 8, alignItems: "center", font: "600 12px system-ui", color: day ? "#1b2029" : "#f4f1e9", background: day ? "#fffc" : "#10151dcc", padding: "6px 10px", borderRadius: 10 }}>
        <b>/dev/city3d</b> {info.rooms} rooms · <span id="fps">{info.fps} fps</span> · {info.calls} draw calls · {Math.round(info.tris / 1000)}k tris · first frame {info.ms} ms {info.picked && `· ${info.picked}`}
        <button onClick={() => { const d = day ? 0 : 1; setDay(d); api.current?.setDay(d); }}>{day ? "night" : "day"}</button>
        <select value={q} onChange={(e) => { const v = e.target.value as Q; setQ(v); api.current?.setQ(v); }}>
          <option>low</option>
          <option>medium</option>
          <option>high</option>
        </select>
      </div>
    </div>
  );
}

function synthetic(seed: LiveRoom[], n: number): LiveRoom[] {
  const cells: [number, number][] = [];
  for (let x = -12; x <= 13; x++) for (let y = -12; y <= 13; y++) if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) cells.push([x, y]);
  cells.sort((a, b) => Math.hypot(a[0] - 0.5, a[1] - 0.5) - Math.hypot(b[0] - 0.5, b[1] - 0.5));
  return cells.slice(0, n).map(([x, y], i) => {
    const s = seed[i % seed.length];
    return { ...s, id: `syn-${i}`, slug: `${s.slug}-${i}`, x, y, netVotes: (i * 13) % 40 };
  });
}

/** ?space=1: demo brand spaces (placements, screens, ambient) on a few rooms. */
function withDemoSpaces(rooms: LiveRoom[]): LiveRoom[] {
  const demo: Record<string, NonNullable<LiveRoom["profile"]["space"]>> = {
    tommyyipxyz: {
      placements: [
        { id: "p1", asset: "prop__bench", anchor: "plot", x: 0.12, z: 0.6, y: 0, rotY: 90, scale: 1.4 },
        { id: "p2", asset: "prop__tree_big", anchor: "plot", x: 0.88, z: 0.12, y: 0, rotY: 0, scale: 1.2 },
        { id: "p3", asset: "prop__drone", anchor: "roof", x: 0.3, z: 0.3, y: 0.15, rotY: 30, scale: 2, tint: "#ff3da5" },
      ],
      screens: [
        { id: "s1", slot: "rooftop-billboard", kind: "youtube", src: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", title: "New video every week" },
        { id: "s2", slot: "plaza-front", kind: "product", title: "AI Builder Course", body: "Ship your first agent in a weekend", price: "$49" },
      ],
      hotspots: [],
      ambient: { light: "#ff3da5", effect: "sparkles" },
    },
    yiplabs: {
      placements: [{ id: "p1", asset: "prop__car", anchor: "plot", x: 0.85, z: 0.5, y: 0, rotY: 90, scale: 1.3, tint: "#2563eb" }],
      screens: [{ id: "s1", slot: "facade-led", kind: "text", title: "We build AI products", body: "Strategy, design and engineering for teams that want to ship." }],
      hotspots: [],
      ambient: { light: "#38bdf8", effect: "snow" },
    },
    novafront: { placements: [], screens: [{ id: "s1", slot: "lobby", kind: "text", title: "NovaFront", body: "Open daily" }], hotspots: [], ambient: { effect: "aurora", light: "#a78bfa" } },
    vital: { placements: [], screens: [], hotspots: [], ambient: { effect: "confetti" } },
  };
  return rooms.map((r) => {
    const s = demo[r.slug.replace(/-d+$/, "")];
    return s ? { ...r, profile: { ...r.profile, space: s } } : r;
  });
}

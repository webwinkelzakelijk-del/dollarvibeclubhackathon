"use client";
/* eslint-disable react-hooks/set-state-in-effect -- dev-only harness */
import { useEffect, useRef, useState } from "react";
import type { LiveRoom } from "@/lib/rooms";
import type { EntranceHandle } from "./entrance";

type Q = "low" | "medium" | "high";

/**
 * T-5 dev harness: the terrace mall (mountCity) + the dome entrance (mountEntrance), ortho camera like the
 * engine shell, bloom on high. Views: arrival (fit the entrance) / overview (the whole dome).
 */
export function EntranceHarness() {
  const host = useRef<HTMLDivElement>(null);
  const [day, setDay] = useState(1);
  const [info, setInfo] = useState("");
  const api = useRef<{ setDay: (d: number) => void; view: (v: "arrival" | "overview" | "inside") => void; e: EntranceHandle } | null>(null);

  useEffect(() => {
    const sp = new URLSearchParams(location.search);
    const d0 = sp.get("day") === "0" ? 0 : 1;
    const q0 = (sp.get("q") as Q) || "high";
    setDay(d0);
    let disposed = false;
    let cleanup = () => {};
    (async () => {
      const [THREE, { orthoForDomCamera, worldToStagePx, PPU }, { mountCity }, { terraceDome }, { mountEntrance }, world] = await Promise.all([
        import("three"),
        import("@/lib/city3d"),
        import("@/features/city3d"),
        import("@/lib/terraces"),
        import("./entrance"),
        fetch("/api/world").then((r) => r.json() as Promise<{ rooms: LiveRoom[] }>),
      ]);
      if (disposed || !host.current) return;
      const el = host.current;
      const rooms = world.rooms;
      const renderer = new THREE.WebGLRenderer({ antialias: q0 !== "low", powerPreference: "high-performance", preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, q0 === "high" ? 2 : 1));
      renderer.setSize(el.clientWidth, el.clientHeight);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      el.appendChild(renderer.domElement);
      const scene = new THREE.Scene();
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
      const cam = { x: 0, y: 160, zoom: 0.62 };
      const applyCam = () => {
        const o = orthoForDomCamera(cam.x, cam.y, cam.zoom, el.clientWidth, el.clientHeight);
        Object.assign(camera, { left: o.left, right: o.right, top: o.top, bottom: o.bottom, near: o.near, far: o.far });
        camera.position.set(o.position.x, o.position.y, o.position.z);
        camera.lookAt(o.target.x, o.target.y, o.target.z);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
      };
      const bg = (d: number) => (scene.background = new THREE.Color(d > 0.5 ? "#e4e8ec" : "#0b1019"));
      bg(d0);
      let composer: { render: () => void; setSize: (w: number, h: number) => void } | null = null;
      let bloom: { strength: number } | null = null;
      if (q0 === "high") {
        const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
          import("three/examples/jsm/postprocessing/EffectComposer.js"),
          import("three/examples/jsm/postprocessing/RenderPass.js"),
          import("three/examples/jsm/postprocessing/UnrealBloomPass.js"),
          import("three/examples/jsm/postprocessing/OutputPass.js"),
        ]);
        const c = new EffectComposer(renderer);
        c.addPass(new RenderPass(scene, camera));
        const b = new UnrealBloomPass(new THREE.Vector2(el.clientWidth, el.clientHeight), 0.45, 0.35, 1.0);
        c.addPass(b);
        c.addPass(new OutputPass());
        composer = c;
        bloom = b;
      }
      const frameCbs = new Set<(dt: number, t: number) => void>();
      const ctx = {
        scene,
        camera,
        renderer,
        quality: q0,
        daylight: d0,
        requestRender: () => {},
        setAnimating: () => {},
        onFrame: (cb: (dt: number, t: number) => void) => (frameCbs.add(cb), () => frameCbs.delete(cb)),
      };
      const city = await mountCity(ctx, rooms, { daylight: d0, quality: q0 });
      const dome = terraceDome(rooms);
      const e = mountEntrance(scene, dome, { renderer, quality: q0, daylight: d0, reveal: sp.get("reveal") === "0" ? 0 : 1 });
      (window as unknown as { __entrance: unknown }).__entrance = e;
      const view = (v: "arrival" | "overview" | "inside") => {
        const a = e.anchor();
        const box = v === "arrival" ? a.frame : { min: new THREE.Vector3(dome.cx - dome.R, dome.baseY, dome.cz - dome.R), max: new THREE.Vector3(dome.cx + dome.R, dome.baseY + dome.R * dome.scaleY, dome.cz + dome.R) };
        if (v === "inside") {
          const p = worldToStagePx(a.inside.x, 0.5, a.inside.z);
          Object.assign(cam, { x: p.x, y: p.y, zoom: 1.1 });
          e.setReveal(0);
        } else {
          if (v === "arrival") e.setReveal(1);
          let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
          const pts: { x: number; y: number; z: number }[] = [];
          if (v === "arrival") pts.push(...a.corners);
          else for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) pts.push({ x, y, z });
          for (const q of pts) {
            const p = worldToStagePx(q.x, q.y, q.z);
            x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
          }
          const pad = v === "arrival" ? 0.92 : 0.9;
          cam.x = (x0 + x1) / 2;
          cam.y = (y0 + y1) / 2;
          cam.zoom = Math.min((el.clientWidth * pad) / (x1 - x0), (el.clientHeight * pad) / (y1 - y0));
        }
        applyCam();
      };
      void PPU;
      view((sp.get("view") as "arrival" | "overview" | "inside") || "arrival");
      if (sp.get("open") === "1") void e.openDoors(10);
      const setDayAll = (d: number) => {
        bg(d);
        city.setDaylight(d);
        e.setDaylight(d);
        if (bloom) bloom.strength = 0.2 + (1 - d) * 0.4;
      };
      setDayAll(d0);
      api.current = { setDay: setDayAll, view, e };
      let last = performance.now();
      let raf = 0;
      let frames = 0;
      const loop = (now: number) => {
        raf = requestAnimationFrame(loop);
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        frameCbs.forEach((cb) => cb(dt, now / 1000));
        e.update(dt, now / 1000, camera);
        if (composer) composer.render();
        else renderer.render(scene, camera);
        frames++;
        (window as unknown as { __frames: number }).__frames = frames;
        if (frames % 60 === 0) setInfo(`${renderer.info.render.calls} calls · ${Math.round(renderer.info.render.triangles / 1000)}k tris · screen ${e.screen.mode}`);
      };
      raf = requestAnimationFrame(loop);
      // click the doors
      const ray = new THREE.Raycaster();
      const click = (ev: PointerEvent) => {
        const r = el.getBoundingClientRect();
        ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
        if (e.pick(ray)) void e.openDoors().then(() => setTimeout(() => void e.closeDoors(), 1500));
      };
      el.addEventListener("pointerup", click);
      const wheel = (ev: WheelEvent) => {
        cam.zoom = Math.min(4, Math.max(0.15, cam.zoom * (ev.deltaY < 0 ? 1.1 : 0.9)));
        applyCam();
      };
      el.addEventListener("wheel", wheel, { passive: true });
      cleanup = () => {
        cancelAnimationFrame(raf);
        el.removeEventListener("pointerup", click);
        el.removeEventListener("wheel", wheel);
        e.dispose();
        city.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
      (window as unknown as { __ready: boolean }).__ready = true;
    })();
    return () => {
      disposed = true;
      cleanup();
    };
  }, []);

  const btn = { font: "600 12px system-ui", padding: "4px 8px", borderRadius: 8, border: "1px solid #8888", cursor: "pointer" } as const;
  return (
    <div style={{ position: "fixed", inset: 0, background: day ? "#e4e8ec" : "#0b1019" }}>
      <div ref={host} style={{ position: "absolute", inset: 0, touchAction: "none" }} />
      <div id="hud" style={{ position: "absolute", left: 10, top: 10, display: "flex", gap: 6, alignItems: "center", font: "600 12px system-ui", color: day ? "#1b2029" : "#f4f1e9", background: day ? "#fffc" : "#10151dcc", padding: "6px 10px", borderRadius: 10 }}>
        <b>/dev/terrace-dome</b> {info}
        <button style={btn} onClick={() => { const d = day ? 0 : 1; setDay(d); api.current?.setDay(d); }}>{day ? "night" : "day"}</button>
        <button style={btn} onClick={() => api.current?.view("arrival")}>arrival</button>
        <button style={btn} onClick={() => api.current?.view("overview")}>overview</button>
        <button style={btn} onClick={() => api.current?.view("inside")}>inside</button>
        <button style={btn} onClick={() => void api.current?.e.openDoors()}>open</button>
        <button style={btn} onClick={() => void api.current?.e.closeDoors()}>close</button>
      </div>
    </div>
  );
}

"use client";
import { useEffect, useRef, useState } from "react";
import type { LiveRoom } from "@/lib/rooms";
import type { SponsorsPayload } from "@/features/launches/sponsor-types";

/**
 * /dev/terrace-ads — the terrace mall (T-1 mountCity) with T-6's ads mounted on city.adAnchors().
 * ?day=1 ?q=low|medium|high ?cx= ?cy= ?zoom=  · click an ad: sponsor -> fly to the store, empty -> "advertise".
 * window.__ads = the ads handle, window.__adsView(cx, cy, zoom) moves the camera (screenshots).
 */
export function TerraceAdsHarness() {
  const host = useRef<HTMLDivElement>(null);
  const [info, setInfo] = useState({ ads: 0, calls: 0, fps: 0, last: "" });
  useEffect(() => {
    const sp = new URLSearchParams(location.search);
    const day = sp.get("day") === "1" ? 1 : 0;
    const q = (sp.get("q") as "low" | "medium" | "high") || "high";
    let cleanup = () => {};
    let gone = false;
    (async () => {
      const [THREE, { orthoForDomCamera, worldToStagePx }, { mountCity }, { mountAds }, world, sponsors] = await Promise.all([
        import("three"),
        import("@/lib/city3d"),
        import("@/features/city3d"),
        import("@/features/terrace/ads"),
        fetch("/api/world").then((r) => r.json() as Promise<{ rooms: LiveRoom[] }>),
        fetch("/api/launches/sponsors").then((r) => (r.ok ? (r.json() as Promise<SponsorsPayload>) : null)),
      ]);
      const el = host.current;
      if (gone || !el) return;
      const renderer = new THREE.WebGLRenderer({ antialias: q !== "low", powerPreference: "high-performance" });
      renderer.setPixelRatio(Math.min(devicePixelRatio, q === "high" ? 2 : 1.25));
      renderer.setSize(el.clientWidth, el.clientHeight);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      el.appendChild(renderer.domElement);
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(day ? "#e9edf1" : "#070b12");
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
      const cam = { x: Number(sp.get("cx") || 0), y: Number(sp.get("cy") || -120), zoom: Number(sp.get("zoom") || 0.5) };
      const applyCam = () => {
        const o = orthoForDomCamera(cam.x, cam.y, cam.zoom, el.clientWidth, el.clientHeight);
        Object.assign(camera, { left: o.left, right: o.right, top: o.top, bottom: o.bottom, near: o.near, far: o.far });
        camera.position.set(o.position.x, o.position.y, o.position.z);
        camera.lookAt(o.target.x, o.target.y, o.target.z);
        camera.updateProjectionMatrix();
      };
      applyCam();
      let dirty = true;
      let animating = false;
      const cbs = new Set<(dt: number, t: number) => void>();
      let last = performance.now();
      let frames = 0;
      let fpsT = last;
      let raf = 0;
      let fly: { from: typeof cam; to: typeof cam; t: number } | null = null;
      const loop = (t: number) => {
        raf = requestAnimationFrame(loop);
        const dt = (t - last) / 1000;
        last = t;
        if (fly) {
          fly.t = Math.min(1, fly.t + dt / 0.9);
          const k = 1 - Math.pow(1 - fly.t, 3);
          cam.x = fly.from.x + (fly.to.x - fly.from.x) * k;
          cam.y = fly.from.y + (fly.to.y - fly.from.y) * k;
          cam.zoom = fly.from.zoom * Math.pow(fly.to.zoom / fly.from.zoom, k);
          applyCam();
          dirty = true;
          if (fly.t >= 1) fly = null;
        }
        if (animating) cbs.forEach((cb) => cb(dt, t / 1000));
        if (dirty || animating) {
          renderer.render(scene, camera);
          dirty = false;
          frames++;
        }
        if (t - fpsT > 1000) {
          setInfo((i) => ({ ...i, fps: Math.round((frames * 1000) / (t - fpsT)), calls: renderer.info.render.calls }));
          frames = 0;
          fpsT = t;
        }
      };
      raf = requestAnimationFrame(loop);
      const requestRender = () => (dirty = true);
      const city = await mountCity(
        { scene, camera, renderer, quality: q, daylight: day, requestRender, setAnimating: (on) => (animating = on), onFrame: (cb) => (cbs.add(cb), () => cbs.delete(cb)) },
        world.rooms,
        { daylight: day, quality: q },
      );
      const flyToStore = (slug: string) => {
        const a = city.anchorOf?.(slug);
        if (!a) return;
        const p = worldToStagePx(a.floor.x, a.floor.y + 0.5, a.floor.z);
        fly = { from: { ...cam }, to: { x: p.x, y: p.y, zoom: 1.8 }, t: 0 };
        city.hover(slug);
      };
      const ads = mountAds(scene, city.adAnchors?.() ?? [], {
        quality: q,
        daylight: day,
        requestRender,
        rooms: world.rooms,
        onOpenStore: (slug) => {
          setInfo((i) => ({ ...i, last: `open ${slug}` }));
          flyToStore(slug);
        },
        onAdvertise: () => setInfo((i) => ({ ...i, last: "advertise -> /admin/sponsors" })),
      });
      ads.update(sponsors);
      setInfo((i) => ({ ...i, ads: ads.group.children.length }));
      const w = window as unknown as Record<string, unknown>;
      w.__ads = ads;
      w.__city = city;
      w.__adsView = (x: number, y: number, z: number) => {
        Object.assign(cam, { x, y, zoom: z });
        applyCam();
        dirty = true;
      };
      w.__adsClickAt = (px: number, py: number) => {
        const r = el.getBoundingClientRect();
        const ray = new THREE.Raycaster();
        ray.setFromCamera(new THREE.Vector2((px / r.width) * 2 - 1, -(py / r.height) * 2 + 1), camera);
        return ads.pick(ray);
      };
      w.__adsReady = true;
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
          const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
          const ray = new THREE.Raycaster();
          ray.setFromCamera(ndc, camera);
          if (!ads.click(ray)) {
            const slug = city.pick(ndc.x, ndc.y);
            if (slug) flyToStore(slug);
          }
        }
        drag = null;
      };
      const wheel = (e: WheelEvent) => {
        cam.zoom = Math.min(4, Math.max(0.15, cam.zoom * (e.deltaY < 0 ? 1.1 : 0.9)));
        applyCam();
        dirty = true;
      };
      el.addEventListener("pointerdown", down);
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      el.addEventListener("wheel", wheel, { passive: true });
      cleanup = () => {
        cancelAnimationFrame(raf);
        el.removeEventListener("pointerdown", down);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        el.removeEventListener("wheel", wheel);
        ads.dispose();
        city.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    })();
    return () => {
      gone = true;
      cleanup();
    };
  }, []);
  return (
    <div style={{ position: "fixed", inset: 0, background: "#070b12" }}>
      <div ref={host} style={{ position: "absolute", inset: 0, touchAction: "none" }} />
      <div id="ads-hud" style={{ position: "absolute", left: 10, top: 10, font: "600 12px system-ui", color: "#f4f1e9", background: "#10151dcc", padding: "6px 10px", borderRadius: 10 }}>
        <b>/dev/terrace-ads</b> · {info.ads} ad objects · {info.calls} draw calls · {info.fps} fps {info.last && `· ${info.last}`}
      </div>
    </div>
  );
}

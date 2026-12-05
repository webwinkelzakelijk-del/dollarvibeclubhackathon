"use client";
import { useEffect, useRef, useState } from "react";
import type { LiveRoom } from "@/lib/rooms";
import type { HoloCameraState, Tier } from "@/components/world/holo/contract";
import type { HoloMapExtra } from "@/features/holo/map";

/**
 * H-2 harness: mounts the map engine full-screen, adds a throwaway glowing-box layer per room (stand-in for H-3's
 * blocks, to test picking + bloom), and shows camera / perf readouts + the minimap.
 */
export function HoloMapHarness() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const miniHost = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HoloMapExtra | null>(null);
  const [cam, setCam] = useState<HoloCameraState | null>(null);
  const [perf, setPerf] = useState({ calls: 0, tris: 0, fps: 0 });
  const [picked, setPicked] = useState("");
  const [hover, setHover] = useState("");

  useEffect(() => {
    const sp = new URLSearchParams(location.search);
    const tier = Math.max(0, Math.min(4, Number(sp.get("tier") ?? 3))) as Tier;
    let disposed = false;
    let cleanup = () => {};
    (async () => {
      const [THREE, { createHoloMap }, world] = await Promise.all([
        import("three"),
        import("@/features/holo/map"),
        fetch("/api/world")
          .then((r) => r.json() as Promise<{ rooms: LiveRoom[] }>)
          .catch(() => ({ rooms: [] as LiveRoom[] })),
      ]);
      const canvas = canvasRef.current;
      if (disposed || !canvas) return;
      const rooms = world.rooms ?? [];
      const zoom = Number(sp.get("zoom") || 0);
      const startAt = sp.get("cx") ? { x: Number(sp.get("cx")), y: 0, z: Number(sp.get("cz") || 0) } : null;
      const map = createHoloMap(canvas, {
        rooms,
        tier,
        reducedMotion: sp.get("rm") === "1",
        width: canvas.clientWidth,
        height: canvas.clientHeight,
        startAt,
      });
      mapRef.current = map;
      (window as unknown as { __holoMap: unknown }).__holoMap = map;

      // ?blocks=h3: H-3's real blocks layer on this map (integration test); default: throwaway stand-in boxes
      if (sp.get("blocks") === "h3") {
        const { mountBlocks } = await import("@/features/holo/blocks");
        const blocks = mountBlocks(map.layer("blocks"), {
          rooms,
          tier,
          camera: map.camera,
          requestRender: map.requestRender,
          setAnimating: map.setAnimating,
          onFrame: map.onFrame,
          timeUniform: map.timeUniform,
          cellToWorld: map.cellToWorld,
          cellSize: map.cellSize,
          groundY: map.groundY,
          camera3: map.camera3,
          viewport: () => ({ width: canvas.clientWidth, height: canvas.clientHeight }),
        });
        (window as unknown as { __holoBlocks: unknown }).__holoBlocks = blocks;
      }
      let mesh: import("three").InstancedMesh | null = null;
      if (sp.get("blocks") !== "0" && sp.get("blocks") !== "h3" && rooms.length) {
        const g = new THREE.BoxGeometry(1, 1, 1);
        g.translate(0, 0.5, 0);
        const m = new THREE.MeshBasicMaterial({ color: 0x3aa0ff });
        mesh = new THREE.InstancedMesh(g, m, rooms.length);
        const mat = new THREE.Matrix4();
        rooms.forEach((r, i) => {
          const p = map.cellToWorld(r.x, r.y);
          const h = 14 + Math.max(0, r.netVotes) * 2;
          mat.makeScale(map.cellSize * 0.56, h, map.cellSize * 0.56).setPosition(p.x, 0, p.z);
          mesh!.setMatrixAt(i, mat);
          mesh!.setColorAt(i, new THREE.Color(r.isSeed && i % 5 === 0 ? 0xf2c06b : 0x3aa0ff));
        });
        map.layer("blocks").add(mesh);
      }

      const off = map.onCamera((s) => {
        if (s.settled) setCam({ ...s, target: { ...s.target } });
      });
      let frames = 0;
      let ft = performance.now();
      const offDrawn = map.onDrawn!((t) => {
        frames++;
        if (t - ft > 500) {
          setPerf({ calls: map.stats.drawCalls, tris: map.stats.triangles, fps: Math.round((frames * 1000) / (t - ft)) });
          frames = 0;
          ft = t;
        }
      });
      // host-style picking: pointermove hover + click without drag
      const rc = new THREE.Raycaster();
      let down = { x: 0, y: 0 };
      const pick = (e: PointerEvent | MouseEvent) => {
        const r = canvas.getBoundingClientRect();
        const x = e.clientX - r.left;
        const y = e.clientY - r.top;
        if (mesh) {
          map.setRaycaster(rc, x, y);
          const hit = rc.intersectObject(mesh)[0];
          if (hit && hit.instanceId !== undefined) return { room: rooms[hit.instanceId], ground: null };
        }
        return { room: null, ground: map.pickGround(x, y) };
      };
      const onMove = (e: PointerEvent) => {
        const p = pick(e);
        setHover(p.room ? p.room.profile.name : "");
        canvas.style.cursor = p.room ? "pointer" : "grab";
      };
      const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
      const onClick = (e: MouseEvent) => {
        if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
        const p = pick(e);
        if (p.room) {
          setPicked(p.room.profile.name);
          const w = map.cellToWorld(p.room.x, p.room.y);
          void map.camera3.flyTo(w, { distance: 260, tilt: 1 });
        } else if (p.ground) setPicked(`ground ${p.ground.x.toFixed(0)}, ${p.ground.z.toFixed(0)}`);
      };
      canvas.addEventListener("pointermove", onMove);
      canvas.addEventListener("pointerdown", onDown);
      canvas.addEventListener("click", onClick);
      const onResize = () => map.setSize(canvas.clientWidth, canvas.clientHeight);
      window.addEventListener("resize", onResize);

      const mm = map.minimap?.();
      if (mm && miniHost.current) miniHost.current.appendChild(mm);
      map.setRooms(rooms);
      if (zoom > 0) map.camera3.setState({ x: startAt?.x ?? 0, z: startAt?.z ?? 0, dist: 2000 / zoom }, { ms: 0 });
      if (sp.get("noreveal") === "1" || startAt) map.shared.uReveal.value = 1;
      else void map.reveal();
      map.requestRender();

      cleanup = () => {
        off();
        offDrawn();
        canvas.removeEventListener("pointermove", onMove);
        canvas.removeEventListener("pointerdown", onDown);
        canvas.removeEventListener("click", onClick);
        window.removeEventListener("resize", onResize);
        map.dispose();
      };
    })();
    return () => {
      disposed = true;
      cleanup();
    };
  }, []);

  const km = cam ? (cam.metresPerPx * 110) / 1000 : 0;
  const btn = "border border-[rgba(244,241,233,0.3)] px-2 py-1 hover:bg-[rgba(114,198,189,0.15)]";
  return (
    <div style={{ position: "fixed", inset: 0, background: "#10151d", overflow: "hidden" }}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />
      <div
        style={{ position: "absolute", left: 16, top: 16, color: "#F4F1E9", font: "11px/1.6 ui-monospace, monospace", letterSpacing: "0.1em" }}
        data-testid="holo-map-readout"
      >
        <div>HOLO MAP · H-2 HARNESS</div>
        <div>
          ZOOM {cam ? cam.zoom.toFixed(2) : "-"}X · TILT {cam ? Math.round(cam.tilt * 100) : 0}% · {km.toFixed(2)} KM / 110PX
        </div>
        <div>
          CALLS {perf.calls} · TRIS {(perf.tris / 1000).toFixed(0)}K · FPS {perf.fps}
        </div>
        <div>HOVER {hover || "-"}</div>
        <div>PICK {picked || "-"}</div>
        <div style={{ display: "flex", gap: 6, marginTop: 6, pointerEvents: "auto" }}>
          <button className={btn} onClick={() => mapRef.current?.home?.()}>HOME</button>
          <button className={btn} onClick={() => mapRef.current?.zoomBy?.(1)}>+</button>
          <button className={btn} onClick={() => mapRef.current?.zoomBy?.(-1)}>-</button>
          <button className={btn} onClick={() => void mapRef.current?.reveal()}>REVEAL</button>
          <button className={btn} onClick={() => void mapRef.current?.camera3.flyTo({ x: 0, y: 0, z: 0 }, { distance: 300 })}>
            CENTER CLOSE
          </button>
        </div>
      </div>
      <div ref={miniHost} style={{ position: "absolute", left: 16, bottom: 16, width: 128, height: 128, border: "1px solid rgba(244,241,233,0.3)" }} className="[&>canvas]:h-full [&>canvas]:w-full" />
    </div>
  );
}

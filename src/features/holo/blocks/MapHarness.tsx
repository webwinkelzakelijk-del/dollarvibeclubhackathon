"use client";
/**
 * /dev/holo-blocks?map=holo — the blocks layer on H-2's real map engine (createHoloMap), wired the way the
 * world host does it (contract.ts): the map owns drag / wheel / pinch, we do pointermove hover and click picking.
 */
import { useEffect, useRef, useState } from "react";
import type { LiveRoom } from "@/lib/rooms";
import type { HoloMap, Tier } from "@/components/world/holo/contract";
import { BlocksOverlay, type NeighborToast } from "./BlocksOverlay";
import type { BlocksHandle } from "./types";

export function MapHarness() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [blocks, setBlocks] = useState<BlocksHandle | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [toasts, setToasts] = useState<NeighborToast[]>([]);
  const [perf, setPerf] = useState("");

  useEffect(() => {
    const sp = new URLSearchParams(location.search);
    const tier = Math.max(0, Math.min(4, Number(sp.get("tier") ?? 3))) as Tier;
    let disposed = false;
    let cleanup = () => {};
    (async () => {
      const [{ createHoloMap }, { mountBlocks, HUB_ID }, world] = await Promise.all([
        import("@/features/holo/map"),
        import("./index"),
        fetch("/api/world").then((r) => r.json() as Promise<{ rooms: LiveRoom[] }>),
      ]);
      const canvas = canvasRef.current;
      if (disposed || !canvas) return;
      let rooms = world.rooms ?? [];
      const map = (await createHoloMap(canvas, { rooms, tier, reducedMotion: false, width: canvas.clientWidth, height: canvas.clientHeight })) as HoloMap & {
        setRaycaster?: unknown;
        shared?: { uReveal: { value: number } };
        setRooms?: (r: LiveRoom[]) => void;
      };
      const b = mountBlocks(map.layer("blocks"), {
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
        onRoomView: (s) => setFocused(s),
        onOpenProfile: (s) => window.open(`/p/${s}`, "_self"),
      });
      setBlocks(b);
      Object.assign(window, { __holoMap: map, __holoBlocks: b });

      const ndc = (e: PointerEvent | MouseEvent) => {
        const r = canvas.getBoundingClientRect();
        return [((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1] as const;
      };
      let down = { x: 0, y: 0 };
      const onMove = (e: PointerEvent) => {
        if (e.buttons) return;
        const [x, y] = ndc(e);
        const id = b.focused ? null : b.pick(x, y);
        b.hover(id);
        setHovered(id);
        canvas.style.cursor = id ? "pointer" : "grab";
      };
      const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
      const onClick = (e: MouseEvent) => {
        if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
        const [x, y] = ndc(e);
        if (b.click(x, y)) return;
        const id = b.pick(x, y);
        if (b.focused) {
          if (id !== b.focused) void b.focus(null);
        } else if (id === HUB_ID) map.home?.();
        else if (id) void b.focus(id);
      };
      canvas.addEventListener("pointermove", onMove);
      canvas.addEventListener("pointerdown", onDown);
      canvas.addEventListener("click", onClick);
      const onResize = () => map.setSize(canvas.clientWidth, canvas.clientHeight);
      window.addEventListener("resize", onResize);
      let frames = 0;
      let ft = performance.now();
      const offDrawn = map.onDrawn?.((t) => {
        frames++;
        if (t - ft > 1000) {
          setPerf(`draw calls ${map.stats.drawCalls} · tris ${map.stats.triangles} · ${Math.round((frames * 1000) / (t - ft))} fps`);
          frames = 0;
          ft = t;
        }
      });
      map.setRooms?.(rooms);
      const zoom = Number(sp.get("zoom") || 0);
      if (zoom > 0) void map.camera3.setState({ x: 0, z: 0, dist: 3400 / zoom }, { ms: 0 });
      if (map.shared && sp.get("noreveal") === "1") map.shared.uReveal.value = 1;
      else void map.reveal();
      const f = sp.get("focus");
      if (f) setTimeout(() => void b.focus(f), 600);

      const sim = {
        simulate: () => {
          const used = new Set(rooms.map((r) => `${r.x},${r.y}`));
          const free = [[3, 0], [3, 1], [-1, 2], [3, 2], [0, 3], [1, 3], [-2, 0], [-2, 1]].find(([x, y]) => !used.has(`${x},${y}`));
          if (!free) return;
          const tpl = rooms[rooms.length % rooms.length];
          const room: LiveRoom = { ...tpl, id: `sim-${rooms.length}`, slug: `sim-${rooms.length}`, x: free[0], y: free[1], netVotes: 0, profile: { ...tpl.profile, name: "Fernwood", category: "Retail" } };
          rooms = [...rooms, room];
          b.update(rooms);
          b.construct(room.slug);
          const id = Date.now();
          setToasts((t) => [...t, { id, slug: room.slug, name: room.profile.name, category: room.profile.category }]);
          setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5200);
        },
        vote: (slug: string, by = 10) => {
          rooms = rooms.map((r) => (r.slug === slug ? { ...r, netVotes: r.netVotes + by } : r));
          b.update(rooms);
        },
      };
      Object.assign(window, { __holoSim: sim });

      cleanup = () => {
        offDrawn?.();
        canvas.removeEventListener("pointermove", onMove);
        canvas.removeEventListener("pointerdown", onDown);
        canvas.removeEventListener("click", onClick);
        window.removeEventListener("resize", onResize);
        b.dispose();
        map.dispose();
      };
    })();
    return () => {
      disposed = true;
      cleanup();
    };
  }, []);

  return (
    <div style={{ position: "fixed", inset: 0, background: "#020814", overflow: "hidden" }}>
      <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", touchAction: "none" }} />
      <BlocksOverlay
        blocks={blocks}
        hovered={hovered}
        focused={focused}
        mainframeButton
        onBack={() => void blocks?.focus(null)}
        onOpenProfile={(s) => window.open(`/p/${s}`, "_self")}
        toasts={toasts}
        onToastClick={(s) => void blocks?.focus(s)}
      />
      <div style={{ position: "fixed", left: 16, top: 16, display: "flex", gap: 8, zIndex: 50 }}>
        <span className="holo-label holo-ice" style={{ alignSelf: "center" }}>
          H-3 blocks · on H-2 map
        </span>
        <button className="holo-btn holo-btn-sm holo-btn-glass" data-testid="sim-approve" onClick={() => (window as unknown as { __holoSim: { simulate: () => void } }).__holoSim.simulate()}>
          Simulate approve
        </button>
        <button className="holo-btn holo-btn-sm holo-btn-glass" data-testid="sim-vote" onClick={() => hovered && (window as unknown as { __holoSim: { vote: (s: string, n?: number) => void } }).__holoSim.vote(focused ?? hovered, 10)}>
          +10 votes (hovered)
        </button>
      </div>
      <div className="holo-num holo-dim" style={{ position: "fixed", left: 16, bottom: 14, zIndex: 50 }}>
        {perf}
      </div>
    </div>
  );
}

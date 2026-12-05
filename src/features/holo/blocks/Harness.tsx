"use client";
/**
 * /dev/holo-blocks — H-3 harness: a minimal stand-in map (dark ground + cell grid + a tiny camera controller
 * with flyTo via GSAP) so the blocks layer can be developed before H-2's engine lands. It wires the same
 * hooks the world host passes (requestRender / setAnimating / onFrame / timeUniform / camera3).
 *
 * Query: ?focus=<slug> opens a room view · ?build=1 runs a construction on load · ?votes=<slug> grows one
 */
import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import gsap from "gsap";
import type { LiveRoom } from "@/lib/rooms";
import { holoSound } from "@/features/holo/ui/sound";
import { mountBlocks, HUB_ID } from "./index";
import { BlocksOverlay, type NeighborToast } from "./BlocksOverlay";
import type { BlocksHandle, P3 } from "./types";
import { CELL } from "./layout";
import { MapHarness } from "./MapHarness";

type Cam = { tx: number; ty: number; tz: number; dist: number; yaw: number; tilt: number };

const GROUND_FRAG = /* glsl */ `
uniform float uTime;
uniform float uCell;
varying vec3 vW;
void main() {
  vec2 g = vW.xz / uCell;
  vec2 f = abs(fract(g) - 0.5);
  float line = 1.0 - smoothstep(0.0, fwidth(g.x) * 1.5 + 0.004, 0.5 - max(f.x, f.y));
  vec2 g4 = vW.xz / (uCell * 4.0);
  vec2 f4 = abs(fract(g4) - 0.5);
  float road = 1.0 - smoothstep(0.0, fwidth(g4.x) * 2.0 + 0.003, 0.5 - max(f4.x, f4.y));
  float r = length(vW.xz) / (uCell * 9.0);
  float vign = exp(-r * r * 0.8);
  vec3 col = vec3(0.008, 0.03, 0.08) * (0.5 + 0.8 * vign);
  col += vec3(0.18, 0.55, 1.0) * (line * 0.08 + road * 0.32) * (0.25 + vign);
  gl_FragColor = vec4(col, 1.0);
}`;
const GROUND_VERT = /* glsl */ `
varying vec3 vW;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

/** free plots for the "simulate approve" button (outside the 10 demo brands) */
const FREE = [[3, 0], [3, 1], [-1, 2], [3, 2], [0, 3], [1, 3], [-2, 0], [-2, 1], [2, -1], [-1, 3], [3, -1], [-2, 2]];
const DEMO_NAMES = [["Lumen Labs", "AI tools"], ["Okto Café", "Food & drink"], ["Parcel Pilot", "Logistics"], ["Studio Nine", "Web design"], ["Fernwood", "Retail"], ["Quanta Bank", "Finance"]];

export function BlocksHarness() {
  const [onMap, setOnMap] = useState<boolean | null>(null);
  useEffect(() => setOnMap(new URLSearchParams(location.search).get("map") === "holo"), []);
  if (onMap === null) return null;
  return onMap ? <MapHarness /> : <StandInHarness />;
}

function StandInHarness() {
  const host = useRef<HTMLDivElement>(null);
  const [blocks, setBlocks] = useState<BlocksHandle | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [toasts, setToasts] = useState<NeighborToast[]>([]);
  const [stats, setStats] = useState("");
  const roomsRef = useRef<LiveRoom[]>([]);

  const toast = useCallback((r: LiveRoom) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, slug: r.slug, name: r.profile.name, category: r.profile.category }]);
    holoSound.play("toast");
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5200);
  }, []);

  useEffect(() => {
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.setClearColor(0x020814, 1);
    el.appendChild(renderer.domElement);
    renderer.domElement.style.touchAction = "none";
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x020814, 0.006);
    const camera = new THREE.PerspectiveCamera(38, el.clientWidth / el.clientHeight, 0.5, 2000);
    const time = { value: 0 };

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(800, 800).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({ vertexShader: GROUND_VERT, fragmentShader: GROUND_FRAG, uniforms: { uTime: time, uCell: { value: CELL } } }),
    );
    scene.add(ground);
    const layer = new THREE.Group();
    layer.name = "blocks";
    scene.add(layer);

    /* camera controller: target + distance + yaw; tilt follows zoom (top-down far, 3/4 near) */
    const cam: Cam = { tx: 0, ty: 0, tz: 0, dist: 110, yaw: Math.PI * 0.25, tilt: -1 };
    const tiltFor = (d: number) => THREE.MathUtils.lerp(0.95, 1.38, THREE.MathUtils.smoothstep(d, 25, 160)); // polar angle from horizontal
    const applyCam = () => {
      const pitch = cam.tilt >= 0 ? cam.tilt : tiltFor(cam.dist);
      const c = Math.cos(pitch);
      camera.position.set(cam.tx + Math.sin(cam.yaw) * c * cam.dist, cam.ty + Math.sin(pitch) * cam.dist, cam.tz + Math.cos(cam.yaw) * c * cam.dist);
      camera.lookAt(cam.tx, cam.ty, cam.tz);
      camera.updateMatrixWorld();
    };
    applyCam();

    let need = true;
    let anim = 0;
    let locked = false;
    const frameCbs = new Set<(dt: number, t: number) => void>();
    const requestRender = () => {
      need = true;
    };
    let last = performance.now();
    let lastAmbient = 0;
    let frames = 0;
    let raf = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      const ambient = t - lastAmbient > 1000 / 30;
      if (!need && anim <= 0 && !ambient) return;
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      if (ambient) lastAmbient = t;
      time.value += dt;
      frameCbs.forEach((cb) => cb(dt, time.value));
      applyCam();
      renderer.render(scene, camera);
      need = false;
      frames++;
    };
    raf = requestAnimationFrame(loop);
    const statT = setInterval(() => setStats(`draw calls ${renderer.info.render.calls} · tris ${renderer.info.render.triangles} · frames ${frames}`), 1000);

    let tween: gsap.core.Tween | null = null;
    const tweenCam = (to: Partial<Cam>, ms: number) =>
      new Promise<void>((resolve) => {
        tween?.kill();
        anim++;
        tween = gsap.to(cam, {
          ...to,
          duration: ms / 1000,
          ease: "expo.inOut",
          onComplete: () => {
            anim--;
            resolve();
          },
          onInterrupt: () => {
            anim--;
            resolve();
          },
        });
      });

    const camera3 = {
      flyTo: (target: P3, o?: { distance?: number; tilt?: number; ms?: number }) => {
        holoSound.play("whoosh");
        const d = o?.distance ?? 30;
        return tweenCam({ tx: target.x, ty: target.y, tz: target.z, dist: d, tilt: o?.tilt != null ? 0.55 + (1 - o.tilt) * 0.6 : tiltFor(d) }, o?.ms ?? 1100);
      },
      getState: () => ({ ...cam, tilt: cam.tilt >= 0 ? cam.tilt : tiltFor(cam.dist) }),
      setState: async (s: unknown, o?: { ms?: number }) => {
        const st = s as Cam;
        await tweenCam({ ...st }, o?.ms ?? 1000);
        cam.tilt = -1; // back to zoom-driven tilt
      },
      setInputLocked: (l: boolean) => {
        locked = l;
      },
    };

    let alive = true;
    let handle: BlocksHandle | null = null;
    const params = new URLSearchParams(location.search);
    fetch("/api/world")
      .then((r) => r.json())
      .then((data: LiveRoom[] | { rooms: LiveRoom[] }) => {
        if (!alive) return;
        const rooms = Array.isArray(data) ? data : data.rooms;
        roomsRef.current = rooms;
        handle = mountBlocks(layer, {
          rooms,
          tier: 3,
          camera: () => camera,
          requestRender,
          setAnimating: (on) => {
            anim += on ? 1 : -1;
          },
          onFrame: (cb) => {
            frameCbs.add(cb);
            return () => frameCbs.delete(cb);
          },
          timeUniform: time,
          cellSize: CELL,
          camera3,
          onRoomView: (s) => setFocused(s),
          onOpenProfile: (s) => {
            location.href = `/p/${s}`;
          },
        });
        setBlocks(handle);
        (window as unknown as { __holoBlocks: BlocksHandle }).__holoBlocks = handle;
        const f = params.get("focus");
        if (f) setTimeout(() => void handle?.focus(f), 300);
        if (params.get("build")) setTimeout(() => simulate(), 400);
      });

    const simulate = () => {
      if (!handle) return;
      const used = new Set(roomsRef.current.map((r) => `${r.x},${r.y}`));
      const cellXY = FREE.find(([x, y]) => !used.has(`${x},${y}`));
      if (!cellXY) return;
      const n = roomsRef.current.length;
      const [name, category] = DEMO_NAMES[n % DEMO_NAMES.length];
      const tpl = roomsRef.current[n % roomsRef.current.length];
      const room: LiveRoom = { ...tpl, id: `sim-${n}`, slug: `sim-${n}`, x: cellXY[0], y: cellXY[1], netVotes: 0, isSeed: false, profile: { ...tpl.profile, name, category } };
      roomsRef.current = [...roomsRef.current, room];
      handle.update(roomsRef.current);
      handle.construct(room.slug);
      toast(room);
    };
    const vote = (slug: string | null, by = 10) => {
      if (!handle) return;
      const s = slug ?? roomsRef.current[Math.floor(Math.random() * roomsRef.current.length)].slug;
      roomsRef.current = roomsRef.current.map((r) => (r.slug === s ? { ...r, netVotes: r.netVotes + by } : r));
      handle.update(roomsRef.current);
    };
    (window as unknown as { __holoSim: unknown }).__holoSim = { simulate, vote, cam };

    /* live events: real approvals and votes */
    const es = new EventSource("/api/events");
    es.addEventListener("world", (e) => {
      const evt = JSON.parse((e as MessageEvent).data) as { type: string; payload: { slug?: string } };
      if (evt.type !== "room.placed" && evt.type !== "room.voted") return;
      void fetch("/api/world")
        .then((r) => r.json())
        .then((data: LiveRoom[] | { rooms: LiveRoom[] }) => {
          const rooms = Array.isArray(data) ? data : data.rooms;
          roomsRef.current = rooms;
          handle?.update(rooms);
          if (evt.type === "room.placed" && evt.payload.slug) {
            handle?.construct(evt.payload.slug);
            const r = rooms.find((x) => x.slug === evt.payload.slug);
            if (r) toast(r);
          }
        });
    });

    /* input: drag pan, wheel zoom, right-drag rotate; click-without-drag picks */
    const cv = renderer.domElement;
    let down: { x: number; y: number; btn: number; moved: boolean } | null = null;
    const ndcOf = (e: PointerEvent | MouseEvent) => {
      const r = cv.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1] as const;
    };
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY, btn: e.button, moved: false };
      cv.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (down && !locked) {
        const dx = e.clientX - down.x;
        const dy = e.clientY - down.y;
        if (Math.hypot(dx, dy) > 6 || down.moved) {
          down.moved = true;
          down.x = e.clientX;
          down.y = e.clientY;
          if (down.btn === 2) cam.yaw -= dx * 0.005;
          else {
            const k = cam.dist / el.clientHeight;
            const cs = Math.cos(cam.yaw);
            const sn = Math.sin(cam.yaw);
            cam.tx -= (dx * cs + dy * sn) * k * 1.2;
            cam.tz -= (-dx * sn + dy * cs) * k * 1.2;
          }
          requestRender();
        }
        return;
      }
      if (!handle) return;
      const [x, y] = ndcOf(e);
      const id = handle.pick(x, y);
      handle.hover(id);
      setHovered(handle.focused ? null : id);
      cv.style.cursor = id ? "pointer" : "grab";
    };
    const onUp = (e: PointerEvent) => {
      const wasDrag = down?.moved;
      down = null;
      if (wasDrag || !handle) return;
      const [x, y] = ndcOf(e);
      if (handle.click(x, y)) return;
      const id = handle.pick(x, y);
      if (handle.focused) {
        if (!id || id !== handle.focused) void handle.focus(null);
        return;
      }
      if (id === HUB_ID) void camera3.flyTo({ x: 0, y: 0, z: 0 }, { distance: 55, ms: 1000 });
      else if (id) void handle.focus(id);
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (locked) return;
      cam.dist = THREE.MathUtils.clamp(cam.dist * Math.exp(e.deltaY * 0.0012), 14, 260);
      requestRender();
    };
    cv.addEventListener("pointerdown", onDown);
    cv.addEventListener("pointermove", onMove);
    cv.addEventListener("pointerup", onUp);
    cv.addEventListener("wheel", onWheel, { passive: false });
    cv.addEventListener("contextmenu", (e) => e.preventDefault());
    const onResize = () => {
      renderer.setSize(el.clientWidth, el.clientHeight);
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
      requestRender();
    };
    window.addEventListener("resize", onResize);
    const onVis = () => {
      if (document.hidden) cancelAnimationFrame(raf);
      else raf = requestAnimationFrame(loop);
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      alive = false;
      es.close();
      clearInterval(statT);
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVis);
      handle?.dispose();
      renderer.dispose();
      cv.remove();
    };
  }, [toast]);

  const sim = () => (window as unknown as { __holoSim?: { simulate: () => void; vote: (s: string | null, by?: number) => void } }).__holoSim;

  return (
    <div style={{ position: "fixed", inset: 0, background: "#020814", overflow: "hidden" }}>
      <div ref={host} style={{ position: "absolute", inset: 0 }} />
      <BlocksOverlay
        blocks={blocks}
        hovered={hovered}
        focused={focused}
        mainframeButton
        onBack={() => void blocks?.focus(null)}
        onOpenProfile={(s) => {
          location.href = `/p/${s}`;
        }}
        toasts={toasts}
        onToastClick={(s) => void blocks?.focus(s)}
      />
      <div style={{ position: "fixed", left: 16, top: 16, display: "flex", gap: 8, flexWrap: "wrap", zIndex: 50 }}>
        <span className="holo-label holo-ice" style={{ alignSelf: "center", marginRight: 8 }}>
          H-3 · Brands on the map
        </span>
        <button className="holo-btn holo-btn-sm holo-btn-glass holo-cut holo-cut-br holo-cut-sm holo-hair" onClick={() => sim()?.simulate()} data-testid="sim-approve">
          Simulate approve
        </button>
        <button className="holo-btn holo-btn-sm holo-btn-glass holo-cut holo-cut-br holo-cut-sm holo-hair" onClick={() => sim()?.vote(focused ?? hovered, 10)} data-testid="sim-vote">
          +10 votes
        </button>
        <button className="holo-btn holo-btn-sm holo-btn-glass holo-cut holo-cut-br holo-cut-sm holo-hair" onClick={() => blocks?.highlight(blocks.all().filter((b) => b.category.toLowerCase().includes("design")).map((b) => b.slug))}>
          Filter: design
        </button>
        <button className="holo-btn holo-btn-sm holo-btn-glass holo-cut holo-cut-br holo-cut-sm holo-hair" onClick={() => blocks?.highlight(null)}>
          Clear filter
        </button>
      </div>
      <div className="holo-num holo-dim" style={{ position: "fixed", left: 16, bottom: 14, zIndex: 50 }}>
        {stats}
      </div>
    </div>
  );
}

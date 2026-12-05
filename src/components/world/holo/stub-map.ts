/**
 * H-5 stand-in for H-2's map engine (used only until "@/features/holo/map" lands). Implements HoloMap from
 * ./contract with the bare minimum: dark ground + grid, perspective camera that tilts with zoom, drag pan with
 * inertia, wheel / pinch zoom to cursor, render on demand, flyTo. Zero per-frame allocations.
 */
import * as THREE from "three";
import type { HoloCameraState, HoloMap, HoloMapOptions, P3, Tier } from "./contract";

const CELL = 10;
const D_MIN = 22;
const D_MAX = 260;
const D0 = 150;

export function createHoloMap(canvas: HTMLCanvasElement, opts: HoloMapOptions): HoloMap {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: opts.tier >= 2, alpha: false, powerPreference: "high-performance" });
  renderer.setClearColor(0x020814, 1);
  let dprCap = [1, 1, 1.25, 1.5, 2][opts.tier];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
  renderer.setSize(opts.width, opts.height, false);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x020814, 180, 520);
  const cam = new THREE.PerspectiveCamera(40, opts.width / opts.height, 1, 2000);
  const timeUniform = { value: 0 };

  // ground: deep plane + glowing grid
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.MeshBasicMaterial({ color: 0x04112a }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  scene.add(ground);
  const grid = new THREE.GridHelper(400, 40, 0x2f8bff, 0x123060);
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = 0.35;
  scene.add(grid);
  scene.add(new THREE.HemisphereLight(0x5fb6ff, 0x020814, 1.2));
  const sun = new THREE.DirectionalLight(0xdce6ff, 1.4);
  sun.position.set(-60, 120, 40);
  scene.add(sun);

  const layers = new Map<string, THREE.Group>();
  const layer = (name: string) => {
    let g = layers.get(name);
    if (!g) {
      g = new THREE.Group();
      g.name = name;
      scene.add(g);
      layers.set(name, g);
    }
    return g;
  };

  /* ---------------- camera rig ---------------- */
  const target = new THREE.Vector3(opts.startAt?.x ?? 0, 0, opts.startAt?.z ?? 0);
  let dist = opts.startAt ? 70 : D0;
  const vel = new THREE.Vector2();
  let locked = false;
  const tiltOf = (d: number) => 1 - (d - D_MIN) / (D_MAX - D_MIN); // 0 far .. 1 close
  const place = () => {
    const t = Math.max(0, Math.min(1, tiltOf(dist)));
    const phi = THREE.MathUtils.degToRad(8 + 47 * t); // angle from vertical
    cam.position.set(target.x, target.y + dist * Math.cos(phi), target.z + dist * Math.sin(phi));
    cam.lookAt(target);
  };
  place();

  /* ---------------- loop: render on demand ---------------- */
  let raf = 0;
  let animating = 0;
  let dirty = true;
  let last = 0;
  let disposed = false;
  let hidden = document.hidden;
  const frameCbs = new Set<(dt: number, t: number) => void>();
  const drawnCbs = new Set<(t: number, full: boolean) => void>();
  const camCbs = new Set<(s: HoloCameraState) => void>();
  const stats = { frames: 0, drawCalls: 0, triangles: 0, totalMs: 0 };
  let moving = false;
  let settleTimer = 0;
  const camState: HoloCameraState = { zoom: 1, metresPerPx: 1, heading: 0, tilt: 0, target: { x: 0, y: 0, z: 0 }, settled: true };
  const emitCam = (settled: boolean) => {
    camState.zoom = D0 / dist;
    const vh = 2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    camState.metresPerPx = (vh / Math.max(1, renderer.domElement.clientHeight || opts.height)) * 10; // 1 world unit = 10 m
    camState.tilt = Math.max(0, Math.min(1, tiltOf(dist)));
    camState.target.x = target.x;
    camState.target.y = target.y;
    camState.target.z = target.z;
    camState.settled = settled;
    for (const cb of camCbs) cb(camState);
  };
  const cameraMoved = () => {
    dirty = true;
    moving = true;
    clearTimeout(settleTimer);
    settleTimer = window.setTimeout(() => {
      moving = false;
      emitCam(true);
    }, 140);
    kick();
  };
  const kick = () => {
    if (!raf && !disposed && !hidden) raf = requestAnimationFrame(frame);
  };
  const frame = (t: number) => {
    raf = 0;
    if (disposed || hidden) return;
    const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016);
    last = t;
    timeUniform.value = t / 1000;
    // inertia
    if (!dragging && (Math.abs(vel.x) > 0.002 || Math.abs(vel.y) > 0.002)) {
      target.x += vel.x * dt * 60;
      target.z += vel.y * dt * 60;
      const k = 1 - Math.exp(-6 * dt);
      vel.multiplyScalar(1 - k);
      place();
      cameraMoved();
    }
    for (const cb of frameCbs) cb(dt, t / 1000);
    const r0 = performance.now();
    renderer.render(scene, cam);
    stats.totalMs += performance.now() - r0;
    stats.frames++;
    stats.drawCalls = renderer.info.render.calls;
    stats.triangles = renderer.info.render.triangles;
    for (const cb of drawnCbs) cb(t, true);
    if (moving) emitCam(false);
    dirty = false;
    if (animating > 0 || dragging || Math.abs(vel.x) > 0.002 || Math.abs(vel.y) > 0.002) kick();
    else last = 0;
  };
  const requestRender = () => {
    dirty = true;
    kick();
  };
  const onVis = () => {
    hidden = document.hidden;
    if (!hidden) requestRender();
  };
  document.addEventListener("visibilitychange", onVis);

  /* ---------------- input: drag pan, wheel / pinch zoom ---------------- */
  let dragging = false;
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch0 = 0;
  const unitsPerPx = () => (2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))) / Math.max(1, canvas.clientHeight);
  const onDown = (e: PointerEvent) => {
    if (locked) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture?.(e.pointerId);
    dragging = true;
    vel.set(0, 0);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch0 = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };
  const onMove = (e: PointerEvent) => {
    const p = pointers.get(e.pointerId);
    if (!p || locked) return;
    if (pointers.size === 2) {
      p.x = e.clientX;
      p.y = e.clientY;
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch0 > 0) setDist(dist * (pinch0 / d));
      pinch0 = d;
      return;
    }
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    const u = unitsPerPx();
    target.x -= dx * u;
    target.z -= dy * u;
    vel.set((-dx * u) / 2, (-dy * u) / 2);
    clampTarget();
    place();
    cameraMoved();
  };
  const onUp = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (!pointers.size) {
      dragging = false;
      kick();
    }
  };
  const setDist = (d: number) => {
    dist = Math.max(D_MIN, Math.min(D_MAX, d));
    place();
    cameraMoved();
  };
  const ndc = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  const onWheel = (e: WheelEvent) => {
    if (locked) return;
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    const before = ray.ray.intersectPlane(plane, hit) ? hit.clone() : null;
    setDist(dist * Math.exp(e.deltaY * 0.0012));
    if (before) {
      ray.setFromCamera(ndc, cam);
      if (ray.ray.intersectPlane(plane, hit)) {
        target.x += before.x - hit.x;
        target.z += before.z - hit.z;
        clampTarget();
        place();
      }
    }
  };
  const clampTarget = () => {
    target.x = Math.max(-200, Math.min(200, target.x));
    target.z = Math.max(-200, Math.min(200, target.z));
  };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });

  /* ---------------- fly ---------------- */
  let flight: { from: [number, number, number]; to: [number, number, number]; t0: number; ms: number; done: () => void } | null = null;
  const offFly = (() => {
    const cb = () => {
      if (!flight) return;
      const k = Math.min(1, (performance.now() - flight.t0) / flight.ms);
      const e = k >= 1 ? 1 : 1 - Math.pow(2, -10 * k);
      target.x = flight.from[0] + (flight.to[0] - flight.from[0]) * e;
      target.z = flight.from[1] + (flight.to[1] - flight.from[1]) * e;
      dist = flight.from[2] + (flight.to[2] - flight.from[2]) * e;
      place();
      cameraMoved();
      if (k >= 1) {
        const f = flight;
        flight = null;
        animating--;
        f.done();
      }
    };
    frameCbs.add(cb);
    return () => frameCbs.delete(cb);
  })();
  const fly = (x: number, z: number, d: number, ms: number) =>
    new Promise<void>((resolve) => {
      if (flight) {
        animating--;
        flight.done();
      }
      if (opts.reducedMotion || ms <= 0) {
        target.set(x, 0, z);
        dist = d;
        place();
        cameraMoved();
        return resolve();
      }
      vel.set(0, 0);
      flight = { from: [target.x, target.z, dist], to: [x, z, d], t0: performance.now(), ms, done: resolve };
      animating++;
      kick();
    });

  const api: HoloMap = {
    THREE,
    renderer,
    scene,
    camera: () => cam,
    layer,
    requestRender,
    setAnimating: (on) => {
      animating = Math.max(0, animating + (on ? 1 : -1));
      if (on) kick();
    },
    onFrame: (cb) => {
      frameCbs.add(cb);
      return () => frameCbs.delete(cb);
    },
    onDrawn: (cb) => {
      drawnCbs.add(cb);
      return () => drawnCbs.delete(cb);
    },
    timeUniform,
    cellToWorld: (x, y): P3 => ({ x: (x - 0.5) * CELL, y: 0, z: (y - 0.5) * CELL }),
    cellSize: CELL,
    groundY: () => 0,
    camera3: {
      flyTo: (t, o) => fly(t.x, t.z, Math.max(D_MIN, Math.min(D_MAX, o?.distance ?? 40)), o?.ms ?? 900),
      getState: () => ({ x: target.x, z: target.z, d: dist }),
      setState: (s, o) => {
        const st = s as { x: number; z: number; d: number };
        return fly(st.x, st.z, st.d, o?.ms ?? 800);
      },
      setInputLocked: (l) => {
        locked = l;
        if (l) {
          pointers.clear();
          dragging = false;
        }
      },
    },
    onCamera: (cb) => {
      camCbs.add(cb);
      cb(camState);
      return () => camCbs.delete(cb);
    },
    reveal: () => Promise.resolve(),
    zoomBy: (steps) => void fly(target.x, target.z, Math.max(D_MIN, Math.min(D_MAX, dist * Math.pow(0.7, steps))), 400),
    home: () => void fly(0, 0, D0, 800),
    minimap: () => null,
    setSize: (w, h) => {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
      requestRender();
      emitCam(true);
    },
    setTier: (t: Tier) => {
      dprCap = [1, 1, 1.25, 1.5, 2][t];
      api.setSize(canvas.clientWidth || opts.width, canvas.clientHeight || opts.height);
    },
    stats,
    dispose: () => {
      disposed = true;
      offFly();
      cancelAnimationFrame(raf);
      clearTimeout(settleTimer);
      document.removeEventListener("visibilitychange", onVis);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("wheel", onWheel);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      renderer.dispose();
    },
  };
  emitCam(true);
  requestRender();
  void dirty;
  return api;
}

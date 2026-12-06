/**
 * R-2 — the editor's live 3D preview: buildBrandSpace() (the same renderer hook R-1 uses) + an orbit camera,
 * item picking / dragging on the grid, a footprint ghost and a selection box. Renders on demand (plus a 30 fps
 * ambient tick only while particles are on). Pointer: drag an item = move it; drag empty space = orbit;
 * wheel / pinch = zoom; right-drag or two-finger drag = pan.
 */
import * as THREE from "three";
import { buildBrandSpace, type BrandSpace } from "../build";
import { footprint } from "../catalog";
import type { BrandSpaceSpec } from "../spec";

export type PreviewOpts = {
  spec: BrandSpaceSpec;
  name: string;
  brand: string | null;
  brandAccent: string | null;
  logo: string | null;
  onSelect: (id: string | null) => void;
  /** live move while dragging an item (cell of its footprint corner) */
  onDrag: (id: string, x: number, z: number) => void;
  /** drag finished (commit to history) */
  onDragEnd: (id: string, moved: boolean) => void;
  /** F-4: the room's files for Downloads shelves ([{ title, url }]) */
  downloads?: { title: string; url?: string }[];
};

export type Preview = {
  setSpec(spec: BrandSpaceSpec): void;
  setSelected(id: string | null): void;
  /** grid cell under a viewport point (for library drops) */
  cellAt(clientX: number, clientY: number): { x: number; z: number } | null;
  ghost(g: { kind: string; x: number; z: number; r: number; ok: boolean } | null): void;
  view(kind: "overview" | "inside" | "top"): void;
  drawCalls(): number;
  snapshot(): string;
  dispose(): void;
};

export function createPreview(canvas: HTMLCanvasElement, o: PreviewOpts): Preview {
  const lowEnd = (navigator.hardwareConcurrency ?? 8) <= 4 || window.innerWidth < 600;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowEnd, alpha: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowEnd ? 1.25 : 2));
  renderer.setClearColor("#0C1017", 1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
  let dirty = true;
  const req = () => (dirty = true);

  const space: BrandSpace = buildBrandSpace(o.spec, { name: o.name, brand: o.brand, brandAccent: o.brandAccent, logo: o.logo, tier: lowEnd ? 2 : 3, onDirty: req, ceiling: false, zones: true, downloads: o.downloads });
  scene.add(space.group);

  // ground slab around the room (one draw call)
  const slab = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshBasicMaterial({ color: "#0E131B" }));
  slab.rotation.x = -Math.PI / 2;
  slab.position.y = -0.02;
  scene.add(slab);

  // ghost footprint + selection box (editor only)
  const ghostMat = new THREE.MeshBasicMaterial({ color: "#72C6BD", transparent: true, opacity: 0.28, depthWrite: false });
  const ghostMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), ghostMat);
  ghostMesh.rotation.x = -Math.PI / 2;
  ghostMesh.visible = false;
  ghostMesh.renderOrder = 5;
  scene.add(ghostMesh);
  const selBox = new THREE.Box3();
  const sel = new THREE.Box3Helper(selBox, new THREE.Color("#F2C06B"));
  sel.visible = false;
  scene.add(sel);
  let selected: string | null = null;

  // orbit state
  const target = new THREE.Vector3(0, 0.6, 0);
  let yaw = 0.42;
  let pitch = 0.72;
  let dist = 24;
  const goal = { yaw, pitch, dist, target: target.clone() };
  const placeCamera = () => {
    camera.position.set(target.x + Math.sin(yaw) * Math.cos(pitch) * dist, target.y + Math.sin(pitch) * dist, target.z + Math.cos(yaw) * Math.cos(pitch) * dist);
    camera.lookAt(target);
    // fold the walls between the camera and the room (wall items, signs and the door frame with them)
    space.setCutaway(-Math.sin(yaw), -Math.cos(yaw), pitch < 1.3 && dist > 4);
  };
  const view: Preview["view"] = (k) => {
    const { w, d } = space.dims;
    if (k === "overview") Object.assign(goal, { yaw: 0.42, pitch: 0.72, dist: Math.max(w, d) * 1.45 });
    else if (k === "top") Object.assign(goal, { yaw: 0, pitch: 1.45, dist: Math.max(w, d) * 1.35 });
    else Object.assign(goal, { yaw: 0, pitch: 0.12, dist: d * 0.5 + 0.5 });
    goal.target.set(0, k === "inside" ? 1.6 : 0.6, k === "inside" ? -0.4 : 0);
    req();
  };
  view("overview");
  yaw = goal.yaw;
  pitch = goal.pitch;
  dist = goal.dist;
  target.copy(goal.target);

  const resize = () => {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / r.height;
    camera.updateProjectionMatrix();
    req();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  // picking helpers (no allocations in the hot path beyond these)
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  const setRay = (cx: number, cy: number) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  };
  const floorAt = (cx: number, cy: number): THREE.Vector3 | null => {
    setRay(cx, cy);
    return ray.ray.intersectPlane(plane, hit);
  };
  const cellAt = (cx: number, cy: number) => {
    const p = floorAt(cx, cy);
    if (!p) return null;
    const { w, d } = space.dims;
    const x = Math.floor(p.x + w / 2);
    const z = Math.floor(p.z + d / 2);
    if (x < 0 || z < 0 || x >= w || z >= d) return null;
    return { x, z };
  };

  // pointer interaction
  const pointers = new Map<number, { x: number; y: number }>();
  let mode: "none" | "orbit" | "pan" | "item" = "none";
  let dragId: string | null = null;
  let grab = { x: 0, z: 0 };
  let moved = false;
  let downAt = { x: 0, y: 0 };
  let pinch0 = 0;

  const onDown = (e: PointerEvent) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    downAt = { x: e.clientX, y: e.clientY };
    moved = false;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch0 = Math.hypot(a.x - b.x, a.y - b.y);
      mode = "pan";
      if (dragId) o.onDragEnd(dragId, false);
      dragId = null;
      return;
    }
    if (e.button === 2 || e.shiftKey) {
      mode = "pan";
      return;
    }
    setRay(e.clientX, e.clientY);
    const h = space.pick(ray.ray);
    if (h) {
      mode = "item";
      dragId = h.id;
      const it = space.spec.items.find((i) => i.id === h.id);
      const c = cellAt(e.clientX, e.clientY);
      grab = it && c ? { x: c.x - it.x, z: c.z - it.z } : { x: 0, z: 0 };
      o.onSelect(h.id);
    } else mode = "orbit";
  };
  const onMove = (e: PointerEvent) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;
    if (Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 4) moved = true;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const dd = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch0 > 0) goal.dist = THREE.MathUtils.clamp(goal.dist * (pinch0 / dd), 4, 60);
      pinch0 = dd;
    }
    if (mode === "orbit") {
      goal.yaw -= dx * 0.006;
      goal.pitch = THREE.MathUtils.clamp(goal.pitch + dy * 0.005, 0.08, 1.5);
      req();
    } else if (mode === "pan") {
      const k = goal.dist * 0.0016;
      const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      goal.target.addScaledVector(right, -dx * k).addScaledVector(fwd, -dy * k);
      goal.target.x = THREE.MathUtils.clamp(goal.target.x, -12, 12);
      goal.target.z = THREE.MathUtils.clamp(goal.target.z, -10, 10);
      req();
    } else if (mode === "item" && dragId && moved) {
      const c = cellAt(e.clientX, e.clientY);
      if (c) o.onDrag(dragId, c.x - grab.x, c.z - grab.z);
    }
  };
  const onUp = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (mode === "item" && dragId) o.onDragEnd(dragId, moved);
    else if (mode === "orbit" && !moved) o.onSelect(null);
    if (pointers.size === 0) mode = "none";
    dragId = null;
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    goal.dist = THREE.MathUtils.clamp(goal.dist * Math.exp(e.deltaY * 0.0012), 4, 60);
    req();
  };
  const onCtx = (e: Event) => e.preventDefault();
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("contextmenu", onCtx);

  const updateSel = () => {
    const b = selected ? space.itemBox(selected) : null;
    sel.visible = !!b;
    if (b) selBox.copy(b).expandByScalar(0.04);
    req();
  };

  // loop: exponential easing toward the goal, render only when something changes
  let raf = 0;
  let last = performance.now();
  let lastAmb = 0;
  const t0 = performance.now();
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const k = 1 - Math.exp(-dt * 12);
    const dy = goal.yaw - yaw;
    const dp = goal.pitch - pitch;
    const dd = goal.dist - dist;
    const moving = Math.abs(dy) + Math.abs(dp) + Math.abs(dd) / 10 + target.distanceTo(goal.target) > 1e-4;
    if (moving) {
      yaw += dy * k;
      pitch += dp * k;
      dist += dd * k;
      target.lerp(goal.target, k);
      dirty = true;
    }
    const ambient = space.spec.ambience.particles !== "none";
    if (ambient && now - lastAmb > 33) {
      lastAmb = now;
      space.tick((now - t0) / 1000);
      dirty = true;
    }
    if (!dirty || document.hidden) return;
    dirty = false;
    placeCamera();
    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(loop);

  return {
    setSpec(spec) {
      space.setSpec(spec);
      updateSel();
    },
    setSelected(id) {
      selected = id;
      updateSel();
    },
    cellAt,
    ghost(g) {
      ghostMesh.visible = !!g;
      if (g) {
        const [fw, fd] = footprint(g.kind, g.r);
        const { w, d } = space.dims;
        ghostMesh.scale.set(fw, fd, 1);
        ghostMesh.position.set(-w / 2 + g.x + fw / 2, 0.02, -d / 2 + g.z + fd / 2);
        ghostMat.color.set(g.ok ? "#72C6BD" : "#F2C06B");
      }
      req();
    },
    view,
    drawCalls: () => space.drawCalls(),
    snapshot: () => {
      placeCamera();
      renderer.render(scene, camera);
      return canvas.toDataURL("image/png");
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextmenu", onCtx);
      space.dispose();
      slab.geometry.dispose();
      (slab.material as THREE.Material).dispose();
      ghostMesh.geometry.dispose();
      ghostMat.dispose();
      sel.dispose();
      renderer.dispose();
    },
  };
}

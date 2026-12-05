import * as THREE from "three";
import type { LiveRoom } from "@/lib/rooms";
import { MALL, mallBounds, mallCells, mallOrthoForDomCamera, mallSlots, mallWorldToStagePx, tierOf, withSponsor, type MallSlot, type UnitOutput } from "@/lib/mall";
import { HiBit } from "../pixel/hibit";
import { MallKit } from "./kit";
import { buildShell, type ShellFloors } from "./shell";
import { fallbackUnit, unitRenderer } from "./units";

/**
 * MALL-1 — mountMall(): the Vibe Tribe MALL, rendered through the HI-BIT 640 pipeline.
 * Same handle shape as city3d's mountCity (update / pick / buildingTopY / focus / unfocus /
 * hover / dispose) plus mall-specific controls (camera, levels, render, resize).
 *
 *   const mall = await mountMall({ renderer, requestRender }, rooms, { daylight, quality });
 *   const size = mall.resize(cssW, cssH, devicePixelRatio);   // canvas css size (pixelated)
 *   mall.setCamera(camX, camY, zoom);                         // DOM stage camera (mall px)
 *   mall.render();                                            // in the host's rAF when dirty
 */
export type Quality = "low" | "medium" | "high";
export type MallContext = {
  renderer: THREE.WebGLRenderer;
  requestRender: () => void;
  setAnimating?: (on: boolean) => void;
  onFrame?: (cb: (dt: number, t: number) => void) => () => void;
};
export type MallOptions = {
  daylight?: number;
  quality?: Quality;
  sponsored?: string[];
  level?: number | null;
  /** host-owned scene (engine=mall shell); default: an own scene */
  scene?: THREE.Scene;
  /** add the mall's own key/fill/hemi lights (default true; the host shell has its own) */
  lights?: boolean;
};

export type MallHandle = {
  update: (rooms: LiveRoom[]) => void;
  pick: (ndcX: number, ndcY: number) => string | null;
  /** world Y of the unit top (sign included) */
  buildingTopY: (slug: string) => number;
  /** DOM stage px of a unit's sign (name pills) — mall projection */
  unitTopStagePx: (slug: string) => { x: number; y: number } | null;
  slotOf: (slug: string) => MallSlot | null;
  focus: (slug: string | null) => void;
  unfocus: () => void;
  hover: (slug: string | null) => void;
  /** float through levels: floors above `level` become ghosts; null = show all */
  setLevel: (level: number | null) => void;
  setDaylight: (d: number) => void;
  setQuality: (q: Quality) => void;
  setSponsored: (slugs: string[]) => void;
  setCamera: (camX: number, camY: number, zoom: number, lookY?: number) => void;
  /** host-driven camera: tell the mall the current DOM zoom (label LOD) */
  syncZoom: (zoom: number) => void;
  resize: (cssW: number, cssH: number, dpr?: number) => { cssWidth: number; cssHeight: number; lowW: number; lowH: number; scale: number };
  render: () => void;
  /** render an external scene/camera through the hi-bit pipeline (host shell: renderer already low-res) */
  renderWith: (scene: THREE.Scene, camera: THREE.Camera, size: { width: number; height: number; scale: number }) => void;
  /** world-space bounds of the mall */
  bounds: () => { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } };
  /** the unit object of a room (for construction animation) */
  unitObject: (slug: string) => THREE.Object3D | null;
  readonly scene: THREE.Scene;
  readonly camera: THREE.OrthographicCamera;
  dispose: () => void;
};

type Unit = { slug: string | null; slot: MallSlot; out: UnitOutput; key: string };

export async function mountMall(ctx: MallContext, rooms: LiveRoom[], opts: MallOptions = {}): Promise<MallHandle> {
  let quality: Quality = opts.quality ?? "medium";
  let daylight = opts.daylight ?? 0;
  let sponsored = new Set(opts.sponsored ?? []);
  let level: number | null = opts.level ?? null;
  const renderer = ctx.renderer;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = false;

  const scene = opts.scene ?? new THREE.Scene();
  const ownScene = !opts.scene;
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 240);
  const hibit = new HiBit(renderer);
  const kit = new MallKit();
  kit.onChange = ctx.requestRender;

  // lights: key from the upper-left (screen) = world −X, soft fill from the right, sky/ground
  const hemi = new THREE.HemisphereLight("#dfe8ff", "#3a3226", 1);
  const key = new THREE.DirectionalLight("#fff4e2", 2.2);
  key.position.set(-10, 14, 2);
  const fill = new THREE.DirectionalLight("#9fb6ff", 0.5);
  fill.position.set(6, 6, 10);
  if (opts.lights !== false) scene.add(hemi, key, fill);

  const root = new THREE.Group();
  scene.add(root);
  let shell: ShellFloors = new Map();
  const units = new Map<string, Unit>(); // key = cell "x,y"
  let camState = { x: 0, y: 0, zoom: 1, lookY: 0 };
  let view = { w: 1280, h: 720 };
  const bySlug = new Map<string, Unit>();
  const unitFloors = new Map<number, THREE.Group>();
  let cellsKey = "";
  let hovered: string | null = null;

  function floorGroup(f: number) {
    let g = unitFloors.get(f);
    if (!g) {
      g = new THREE.Group();
      g.name = `units-f${f}`;
      root.add(g);
      unitFloors.set(f, g);
    }
    return g;
  }

  function rebuildShell() {
    for (const g of shell.values()) {
      root.remove(g);
      g.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    }
    const cells = rooms.map((r) => ({ x: r.x, y: r.y }));
    shell = buildShell(kit, mallBounds(cells), mallCells(cells)).floors;
    for (const g of shell.values()) root.add(g);
  }

  function unitKey(slot: MallSlot, room: LiveRoom | null) {
    return JSON.stringify([slot.premium, room ? [room.slug, room.netVotes, room.profile.name, room.profile.brand, room.profile.building?.signText, room.profile.building?.style] : null, quality]);
  }

  function syncUnits() {
    const bySlugRoom = new Map(rooms.map((r) => [r.slug, r]));
    const wanted = mallSlots(rooms);
    const seen = new Set<string>();
    const render = unitRenderer();
    for (const { slot: raw, slug } of wanted) {
      const cell = raw.cell.join(",");
      seen.add(cell);
      const room = slug ? (bySlugRoom.get(slug) ?? null) : null;
      const slot = withSponsor(raw, !!slug && sponsored.has(slug));
      const k = unitKey(slot, room);
      const prev = units.get(cell);
      if (prev && prev.key === k) continue;
      if (prev) {
        (prev.out.object as THREE.Object3D).removeFromParent();
        prev.out.dispose();
        if (prev.slug) bySlug.delete(prev.slug);
      }
      let out: UnitOutput;
      try {
        out = render(kit, { slot, room, tier: room ? tierOf(room.netVotes) : 1, quality, daylight });
      } catch (e) {
        console.warn("[mall] unit renderer failed, using fallback", e);
        out = fallbackUnit(kit, { slot, room, tier: room ? tierOf(room.netVotes) : 1, quality, daylight });
      }
      const obj = out.object as THREE.Object3D;
      for (const p of (out.pickables as THREE.Object3D[] | undefined) ?? [obj]) p.userData.slug = slug;
      floorGroup(slot.floor).add(obj);
      const u: Unit = { slug, slot, out, key: k };
      units.set(cell, u);
      if (slug) bySlug.set(slug, u);
    }
    for (const [cell, u] of units)
      if (!seen.has(cell)) {
        (u.out.object as THREE.Object3D).removeFromParent();
        u.out.dispose();
        units.delete(cell);
        if (u.slug) bySlug.delete(u.slug);
      }
    hibit.setBrandColours(rooms.map((r) => r.profile.brand?.primary).filter(Boolean) as string[]);
    applyLevel();
  }

  function sync(list: LiveRoom[]) {
    rooms = list;
    const ck = list.map((r) => `${r.x},${r.y}`).sort().join("|");
    if (ck !== cellsKey) {
      cellsKey = ck;
      rebuildShell();
    }
    syncUnits();
    ctx.requestRender();
  }

  // ---------------------------------------------------------------- levels (dollhouse cutaway)
  const ghost = kit.material("ghost");
  function setGhost(g: THREE.Object3D, on: boolean) {
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const basic = (m.material as THREE.MeshBasicMaterial).isMeshBasicMaterial || (m.userData.orig as THREE.MeshBasicMaterial | undefined)?.isMeshBasicMaterial;
      if (on) {
        if (basic) m.visible = false; // signs of ghost floors hide
        else {
          if (!m.userData.orig) m.userData.orig = m.material;
          m.material = ghost;
        }
      } else {
        if (m.userData.orig) {
          m.material = m.userData.orig;
          m.userData.orig = undefined;
        }
        m.visible = true;
      }
    });
  }
  function applyLevel() {
    for (const [f, g] of [...shell, ...unitFloors]) setGhost(g, level !== null && f > level);
    // empty units: their "available" labels only on the focused level or at near zoom (no clutter)
    const near = camState.zoom >= 1.7;
    for (const u of units.values()) {
      if (u.slug) continue;
      const show = (level !== null ? u.slot.floor === level : near) && !(level !== null && u.slot.floor > level);
      (u.out.object as THREE.Object3D).traverse((o) => {
        const mm = o as THREE.Mesh;
        if (mm.isMesh && (mm.material as THREE.MeshBasicMaterial).isMeshBasicMaterial && (mm.material as THREE.MeshBasicMaterial).map) mm.visible = show;
      });
    }
  }

  function applyDaylight() {
    const night = 1 - daylight;
    hemi.intensity = 0.75 + 0.85 * daylight;
    hemi.color.set(daylight > 0.5 ? "#eef4ff" : "#8790a8");
    hemi.groundColor.set(daylight > 0.5 ? "#8d8172" : "#2a2420");
    key.intensity = 0.7 + 1.8 * daylight;
    key.color.set(daylight > 0.5 ? "#fff4e2" : "#ffd9a0");
    fill.intensity = 0.45 + 0.25 * daylight;
    if (ownScene) scene.background = new THREE.Color(daylight > 0.5 ? "#A5ACAF" : "#10151D").lerp(new THREE.Color("#10151D"), night * 0.6);
    kit.setNight(night);
    hibit.setDaylight(daylight);
  }

  sync(rooms);
  applyDaylight();
  hibit.setQuality(quality);

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();


  const handle: MallHandle = {
    scene,
    camera,
    update: (list) => sync(list),
    pick(x, y) {
      ndc.set(x, y);
      ray.setFromCamera(ndc, camera);
      const targets: THREE.Object3D[] = [];
      for (const u of units.values()) {
        if (level !== null && u.slot.floor > level) continue;
        targets.push(...(((u.out.pickables as THREE.Object3D[] | undefined) ?? [u.out.object as THREE.Object3D])));
      }
      const hit = ray.intersectObjects(targets, true)[0];
      let o: THREE.Object3D | null = hit?.object ?? null;
      while (o && o.userData.slug === undefined) o = o.parent;
      return (o?.userData.slug as string | null | undefined) ?? null;
    },
    buildingTopY(slug) {
      return bySlug.get(slug)?.out.topY ?? MALL.unitHeight;
    },
    unitTopStagePx(slug) {
      const u = bySlug.get(slug);
      return u ? mallWorldToStagePx(u.slot.position.x, u.out.topY + 0.02, u.slot.position.z) : null;
    },
    slotOf: (slug) => bySlug.get(slug)?.slot ?? null,
    focus() {
      ctx.requestRender();
    },
    unfocus() {
      ctx.requestRender();
    },
    hover(slug) {
      if (slug === hovered) return;
      const prev = hovered ? bySlug.get(hovered) : null;
      if (prev) (prev.out.object as THREE.Object3D).position.y = 0;
      hovered = slug;
      const u = slug ? bySlug.get(slug) : null;
      if (u) (u.out.object as THREE.Object3D).position.y = 0.04;
      ctx.requestRender();
    },
    setLevel(l) {
      level = l;
      applyLevel();
      ctx.requestRender();
    },
    setDaylight(d) {
      daylight = Math.max(0, Math.min(1, d));
      applyDaylight();
      ctx.requestRender();
    },
    setQuality(q) {
      if (q === quality) return;
      quality = q;
      hibit.setQuality(q);
      syncUnits();
      ctx.requestRender();
    },
    setSponsored(slugs) {
      sponsored = new Set(slugs);
      syncUnits();
      ctx.requestRender();
    },
    setCamera(x, y, zoom, lookY = 0) {
      const nearChanged = camState.zoom >= 1.7 !== zoom >= 1.7;
      camState = { x, y, zoom, lookY };
      if (nearChanged) applyLevel();
      const o = mallOrthoForDomCamera(x, y, zoom, view.w, view.h, lookY);
      camera.left = o.left;
      camera.right = o.right;
      camera.top = o.top;
      camera.bottom = o.bottom;
      camera.near = o.near;
      camera.far = o.far;
      camera.position.set(o.position.x, o.position.y, o.position.z);
      camera.lookAt(o.target.x, o.target.y, o.target.z);
      camera.updateProjectionMatrix();
      ctx.requestRender();
    },
    syncZoom(zoom) {
      if (Math.abs(zoom - camState.zoom) < 1e-3) return;
      const nearChanged = camState.zoom >= 1.7 !== zoom >= 1.7;
      camState.zoom = zoom;
      if (nearChanged) applyLevel();
    },
    resize(cssW, cssH, dpr = 1) {
      view = { w: cssW, h: cssH };
      const r = hibit.resize(cssW, cssH, dpr);
      // the canvas is larger than the viewport by < 1 art pixel: frustum uses the canvas css size
      view = { w: r.cssWidth, h: r.cssHeight };
      handle.setCamera(camState.x, camState.y, camState.zoom, camState.lookY);
      return r;
    },
    render() {
      hibit.render(scene, camera);
    },
    renderWith(sc, cam, size) {
      hibit.setTargetSize(size.width, size.height, size.scale);
      hibit.render(sc, cam);
    },
    bounds() {
      const b = mallBounds(rooms.map((r) => ({ x: r.x, y: r.y })));
      return { min: { x: b.x0, y: 0, z: b.z0 }, max: { x: b.x1 + 1, y: (b.maxFloor + 1) * MALL.floorHeight, z: b.z1 + 1 } };
    },
    unitObject: (slug) => (bySlug.get(slug)?.out.object as THREE.Object3D | undefined) ?? null,
    dispose() {
      scene.remove(root);
      if (opts.lights !== false) scene.remove(hemi, key, fill);
      for (const u of units.values()) u.out.dispose();
      for (const g of shell.values()) g.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      kit.dispose();
      hibit.dispose();
    },
  };
  return handle;
}

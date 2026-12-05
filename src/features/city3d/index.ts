import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { LiveRoom } from "@/lib/rooms";
import { KIT, PPU_Y, worldToStagePx } from "@/lib/city3d";
import { resolveBuilding, type ResolvedBuilding } from "@/features/city/building-svg";
import { DecalAtlas } from "./atlas";
import { buildBuilding, buildDecals } from "./building";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { buildGround, layout, type Ground, type Layout } from "./ground";
import { CityLife, type Quality } from "./life";
import { buildKitCity, createLedMaterial, loadKit } from "./kit";
import { buildSpaces, screenClick, type SpaceLayer } from "./space";
import { buildExtras, EXTRA_PACKS } from "./extras";
import { Construction, hoverRig } from "./fx";
import { buildTerraces, terraceLayout } from "./terraces3d";
import { StoreBuild, type BuildFx } from "./store-build";
import { adAnchors, type AdAnchor } from "./terrace-props";
import { createStorefrontKit, fallbackStorefront, storefrontRenderer } from "./storefronts";
import { mountMallExtras, type MallExtras } from "./mall-extras";
import { watchShadowCasters } from "@/features/terrace/perf";
import "@/features/terrace/shops/register";
import { cellToTerrace, levelCount, storefrontHeight, storefrontTopY, terraceBounds, terraceFrame, terraceSlots, terraceTier, withSponsor, type StorefrontOutput, type TerraceSlot } from "@/lib/terraces";

/** "mall" = the terrace mall (default on this branch); "streets" = the street-grid city. ?layout=streets overrides. */
export function defaultLayout(): "mall" | "streets" {
  if (typeof window !== "undefined") {
    const q = new URLSearchParams(window.location.search).get("layout");
    if (q === "streets" || q === "mall") return q;
  }
  return "mall";
}
import { createAtlasMaterial, createCityMaterial, type CityUniforms } from "./materials";

/**
 * Lane K — the 3D CITY SCENE. Lane C's engine=3d shell owns the renderer, camera, render loop
 * and DOM alignment; it calls mountCity() and gets a small handle back.
 *
 *   const city = await mountCity(ctx, rooms, { daylight, quality });
 *   city.update(rooms); city.pick(ndcX, ndcY) -> slug | null; city.buildingTopY(slug);
 *   city.focus(slug); city.unfocus(); city.setDaylight(d); city.setQuality(q); city.dispose();
 *
 * Everything is procedural (no assets needed). Draw calls ≈ 2 per building (body + sign/logo
 * decal from one shared atlas) + ~10 for ground/trees/lamps/water/traffic.
 */
export type CityContext = {
  scene: THREE.Scene;
  camera: THREE.Camera;
  renderer: THREE.WebGLRenderer;
  quality?: Quality;
  daylight?: number;
  /** ask the shell for one more frame (on-demand rendering) */
  requestRender: () => void;
  /** tell the shell to keep rendering every frame (true while something animates) */
  setAnimating?: (on: boolean) => void;
  /** per-frame callback while animating; dt in seconds. Returns an unsubscribe. */
  onFrame?: (cb: (dt: number, t: number) => void) => () => void;
  /** Lane C shell: quality / daylight changes */
  onSettings?: (cb: (s: { quality: Quality; daylight: number }) => void) => () => void;
};

export type CityOptions = { daylight?: number; quality?: Quality; lights?: boolean; /** false = force procedural buildings */ kit?: boolean; /** slug of the entered room: its building is hidden */ focused?: string | null;
  /** Lane N's Space Editor: single-plot preview (no traffic), focusSlug stays visible */
  editor?: boolean; focusSlug?: string;
  /** "mall" (terrace mall) or "streets" (street grid); default defaultLayout() */
  layout?: "mall" | "streets";
  /** slugs with a sponsored storefront (Lane G sponsor slots); default: the demo-labelled ones */
  sponsored?: string[] };

/** structural type of T-2's StorefrontDoor (src/features/terrace/shops/storefront.ts) */
export type StoreDoor = { object: THREE.Object3D; anchor: () => THREE.Vector3; normal: () => THREE.Vector3; setHover: (on: boolean) => void; setPulse: (on: boolean) => void };

export type CityHandle = {
  /** "mall" when the terrace mall layout is active */
  layout?: "mall" | "streets";
  /** terrace mall: fascia sign point + storefront floor centre (world space) */
  anchorOf?: (slug: string) => { sign: { x: number; y: number; z: number }; floor: { x: number; y: number; z: number } } | null;
  /** terrace mall: world bounds of the whole mall */
  bounds?: () => { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } };
  /** terrace mall: what the default camera fits (plaza + nearest two levels) */
  frame?: () => { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } } | null;
  /** terrace mall: the plaza stage LED wall (world rect facing +Z) for in-world billboard content */
  stageScreen?: () => { center: { x: number; y: number; z: number }; width: number; height: number; facing?: "+x" | "+z" };
  /** terrace mall: every ad location (T-6 mountAds); see terrace-props.ts adAnchors */
  adAnchors?: () => AdAnchor[];
  setSponsored?: (slugs: string[]) => void;
  /** click (not hover) actions in the scene, e.g. a mall "Advertise here" screen; true when handled */
  click?: (ndcX: number, ndcY: number) => boolean;
  /** terrace mall: T-6 ads + T-5 dome entrance (entrance starts at reveal 0 = inside view; the arrival flow uses
   *  mallExtras().setReveal(1) / entrance.pick / openDoors / anchor().corners) */
  mallExtras?: () => MallExtras | null;
  /** play the live construction for a room's storefront; returns its duration in ms */
  construct?: (slug: string) => number;
  slotOf?: (slug: string) => TerraceSlot | null;
  /** T-2's storefront door (store view: hover glow, ENTER plate, touch pulse, push-in target) */
  doorOf?: (slug: string) => StoreDoor | null;
  update: (rooms: LiveRoom[]) => void;
  pick: (ndcX: number, ndcY: number) => string | null;
  buildingTopY: (slug: string) => number;
  /** DOM stage px of a building's top centre (for labels / overlays) */
  buildingTopStagePx: (slug: string) => { x: number; y: number } | null;
  /** hide the entered room's building (the DOM shows the interior); null restores all */
  focus: (slug: string | null) => void;
  /** finish any running live-construction animation immediately */
  skipConstruction: () => void;
  unfocus: () => void;
  /** hover feedback: brand-colour outline */
  hover: (slug: string | null) => void;
  setDaylight: (d: number) => void;
  setQuality: (q: Quality) => void;
  dispose: () => void;
  /** editor helpers: plot-local (0..1) -> world, and pointer -> plot-local hit on the ground */
  plotToWorld: (slug: string, x: number, z: number) => THREE.Vector3 | null;
  pickPlot: (ndcX: number, ndcY: number) => { slug: string | null; x: number; z: number; world: THREE.Vector3 } | null;
};

const NIGHT_GLASS = new THREE.Color("#1a2430");
const DAY_GLASS = new THREE.Color("#a7bfd2");

function tint(b: ResolvedBuilding, led?: string): ResolvedBuilding {
  return led ? { ...b, led } : b;
}
function hueDist(hex: string, h: number): number {
  const o = { h: 0, s: 0, l: 0 };
  new THREE.Color(hex).getHSL(o);
  const d = Math.abs(o.h - h);
  return Math.min(d, 1 - d);
}
function radialTexture(): THREE.Texture {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 128;
  const g = cv.getContext("2d")!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(255,255,255,0.9)");
  grd.addColorStop(0.45, "rgba(255,255,255,0.35)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Taller, more varied skyline in 3D (the spec's floors are a minimum; votes still add floors). */
function skyline(b: ResolvedBuilding, slug: string): ResolvedBuilding {
  let h = 0;
  for (let i = 0; i < slug.length; i++) h = (h * 31 + slug.charCodeAt(i)) >>> 0;
  const min: Record<ResolvedBuilding["style"], number> = { "glass-tower": 5 + (h % 3), office: 4 + (h % 2), "brick-loft": 3 + (h % 3), storefront: 2 + (h % 2), studio: 3 + (h % 2), landmark: 2 + (h % 2) };
  const base = Math.max(b.baseFloors, min[b.style]);
  return { ...b, baseFloors: base, floors: Math.min(12, b.floors + (base - b.baseFloors)) };
}

type Entry = { room: LiveRoom; b: ResolvedBuilding; group: THREE.Group; body: THREE.Mesh; top: number; sig: string; rise: { from: number; t: number } | null };

export async function mountCity(ctx: CityContext, rooms: LiveRoom[], opts: CityOptions = {}): Promise<CityHandle> {
  let quality: Quality = opts.quality ?? ctx.quality ?? "medium";
  const editor = opts.editor === true;
  const mall = (opts.layout ?? defaultLayout()) === "mall";
  let sponsored = new Set(opts.sponsored ?? ["breezedeploy", "tommyyipxyz"]);
  let daylight = opts.daylight ?? ctx.daylight ?? 0;
  if (typeof document !== "undefined" && document.fonts?.ready) await document.fonts.ready.catch(() => {});

  const root = new THREE.Group();
  root.name = "vt-city";
  ctx.scene.add(root);

  const uniforms: CityUniforms = { uNight: { value: 1 - daylight }, uTime: { value: 0 }, uPulse: { value: quality === "low" ? 0 : 1 } };
  const cityMat = createCityMaterial(uniforms);
  const atlas = new DecalAtlas();
  atlas.onChange = () => ctx.requestRender();
  atlas.texture.anisotropy = ctx.renderer.capabilities.getMaxAnisotropy();
  const decalMat = createAtlasMaterial(atlas.texture, uniforms);
  // Lane E's Blender kit when present (public/city3d/manifest.json), else procedural buildings
  const kit = opts.kit === false ? null : await loadKit();
  const ledMat = createLedMaterial(uniforms);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  let kitGroup: THREE.Group | null = null;
  let kitOwned: THREE.Material[] = [];
  const kitWindows: THREE.MeshStandardMaterial[] = [];
  kit?.root.traverse((o) => {
    const mm = (o as THREE.Mesh).material;
    for (const x of Array.isArray(mm) ? mm : mm ? [mm] : []) if ((x.name === "Windows_Lit" || x.name === "M_tile_glass") && !kitWindows.includes(x as THREE.MeshStandardMaterial)) kitWindows.push(x as THREE.MeshStandardMaterial);
  });

  // environment reflections (one-time PMREM, cheap) unless the shell set one
  let pmremTarget: THREE.WebGLRenderTarget | null = null;
  if (!ctx.scene.environment) {
    const pmrem = new THREE.PMREMGenerator(ctx.renderer);
    pmremTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    ctx.scene.environment = pmremTarget.texture;
    pmrem.dispose();
  }

  // lights (sun + sky), driven by daylight
  const lights = new THREE.Group();
  const hemi = new THREE.HemisphereLight("#dfe9ff", "#3a3226", 1);
  const sun = new THREE.DirectionalLight("#fff4e2", 2);
  sun.position.set(-6, 12, -3); // upper-left in screen space
  sun.castShadow = quality === "high";
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  lights.add(hemi, sun, sun.target);
  const shellLights = ctx.scene.children.some((o) => (o as THREE.Light).isLight);
  const ownLights = opts.lights ?? !shellLights;
  if (ownLights) root.add(lights);

  let L: Layout = mall ? terraceLayout(rooms) : layout(rooms);
  let ground: Ground = mall ? buildTerraces(rooms, L, cityMat, kit, uniforms, quality) : buildGround(L, cityMat, quality, kit);
  root.add(ground.group);
  const buildings = new THREE.Group();
  buildings.name = "buildings";
  root.add(buildings);
  let life = new CityLife(L, cityMat, editor ? "low" : quality, brandColours(rooms), kit);
  root.add(life.group);

  const entries = new Map<string, Entry>();
  // live construction / vote growth (kit mode: the building is rendered alone with a clip plane)
  ctx.renderer.localClippingEnabled = true;
  const fx = new Map<string, { c: Construction | BuildFx; owned: THREE.Material[] }>();
  const pendingFx: { slug: string; mode: "build" | "grow"; from: number }[] = [];
  let mountedReady = false;
  let hoverState: { slug: string; dispose: () => void; group: THREE.Group; owned: THREE.Material[] } | null = null;
  const kitEmissive: THREE.MeshStandardMaterial[] = [];
  const kitGold: THREE.MeshStandardMaterial[] = [];
  // night fill: lifts the city out of black without washing the LEDs (cool moonlight)
  const nightFill = new THREE.HemisphereLight("#9db4ff", "#2b2f3c", 0);
  nightFill.name = "night-fill";
  root.add(nightFill);
  // coloured light pools under every building at night (ONE additive mesh)
  const poolTex = radialTexture();
  const pools = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: poolTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0.7 }));
  pools.name = "light-pools";
  pools.renderOrder = 1;
  root.add(pools);
  function rebuildPools() {
    const pos: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const cc = new THREE.Color();
    const quad = (x: number, z: number, s: number, hex: string, k = 1, y = 0.032) => {
      cc.set(hex).multiplyScalar(k);
      const base = pos.length / 3;
      for (const [dx, dz, u, v] of [
        [-s, -s, 0, 0],
        [s, -s, 1, 0],
        [s, s, 1, 1],
        [-s, s, 0, 1],
      ]) {
        pos.push(x + dx, y, z + dz);
        uv.push(u, v);
        col.push(cc.r, cc.g, cc.b);
      }
      idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    };
    for (const e of entries.values()) {
      if (e.room.slug === hidden) continue;
      const { x, y, z } = e.group.position;
      if (mall) quad(x, z + 0.55, 0.55, e.room.profile.space?.ambient?.light ?? e.b.led ?? e.b.facade, 0.9, y + 0.02);
      else quad(x, z, 0.62, e.room.profile.space?.ambient?.light ?? e.b.led ?? e.b.facade);
    }
    // Tribe Center: the brightest, warmest pool in the city
    quad(1, 1, 1.35, "#ffc35a", 1.6, 0.045);
    quad(1, 1, 0.7, "#ffe2a8", 1.2, 0.046);
    // warm pools under every street lamp (same positions as the lamp posts)
    const { land } = L;
    if (!mall) for (let gx = land.x0 + 1; gx <= land.x1; gx++) for (let gz = land.z0 + 1; gz <= land.z1; gz++) if (!(gx === 1 && gz === 1)) quad(gx + 0.11, gz + 0.11, 0.2, "#ffcf8a", 0.9, 0.006);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    pools.geometry.dispose();
    pools.geometry = g;
  }
  // ONE mesh for every sign + logo in the city (atlas UVs) -> 1 draw call
  const decalMesh = new THREE.Mesh(new THREE.BufferGeometry(), decalMat);
  decalMesh.renderOrder = 2;
  decalMesh.name = "decals";
  root.add(decalMesh);
  // ---------------------------------------------------------------- brand spaces (profile.space)
  let spaces: SpaceLayer | null = null;
  let spaceSig = "";
  let spaceGen = 0;
  function rebuildSpaces() {
    // terrace mall: brand spaces (rooftop billboard, facade LED, plot props) are placed on the old grid
    // cells, which now lie in the plaza / zones -> off in the mall (the storefront carries the brand)
    const list = [...entries.values()]
      .filter((e) => !mall && e.room.profile.space && e.room.slug !== hidden)
      .map((e) => ({ slug: e.room.slug, gx: e.room.x, gz: e.room.y, top: 0.025 + e.top, space: e.room.profile.space!, customUrl: e.room.profile.space!.customModel ? `/api/space/model/${encodeURIComponent(e.room.profile.space!.customModel.id)}` : undefined }));
    const sig = JSON.stringify([quality, list.map((s) => [s.slug, s.top, s.space])]);
    if (sig === spaceSig) return;
    spaceSig = sig;
    const gen = ++spaceGen;
    void buildSpaces(kit, list, editor ? "high" : quality, uniforms, ctx.requestRender).then((layer) => {
      if (gen !== spaceGen || disposed) return layer.dispose();
      if (spaces) {
        root.remove(spaces.group);
        spaces.dispose();
      }
      spaces = layer;
      root.add(layer.group);
      if (wantsFrames()) startAnim();
      ctx.requestRender();
    });
  }
  let disposed = false;
  /** T-6 ads + T-5 dome entrance (mall only), mounted after the first sync */
  let mallExtras: MallExtras | null = null;

  let lastSlots: ReturnType<typeof rebuildAtlas> = new Map();
  function rebuildDecals(slots: ReturnType<typeof rebuildAtlas>) {
    lastSlots = slots;
    rebuildPools();
    queueMicrotask(rebuildSpaces);
    if (mall) return rebuildStorefronts();
    if (kit) return rebuildKit(slots);
    const geos: THREE.BufferGeometry[] = [];
    for (const e of entries.values()) {
      const slot = slots.get(e.room.slug);
      if (slot) geos.push(buildDecals(e.b, slot, e.group.position));
    }
    decalMesh.geometry.dispose();
    decalMesh.geometry = geos.length ? mergeGeometries(geos, false)! : new THREE.BufferGeometry();
    geos.forEach((g) => g.dispose());
    decalMesh.geometry.computeBoundingSphere();
  }
  let focusMesh: THREE.LineSegments | null = null;
  let hidden: string | null = opts.focused ?? null;

  function applyDaylight() {
    const night = 1 - daylight;
    uniforms.uNight.value = night;
    nightFill.intensity = 0.55 * night;
    // emissive kit/library materials: brighter at night (arch, lobbies, lamps, teal edges)
    for (const m of kitEmissive) {
      const base = (m.userData.baseEI as number | undefined) ?? (m.userData.baseEI = m.emissiveIntensity);
      const boost = m.name === "E_arch" ? 2.6 : m.name === "E_city_interior" ? 1.6 : m.name.startsWith("E_lamp") || m.name === "E_bulb" || m.name === "E_path_light" ? 1.8 : 1.1;
      m.emissiveIntensity = base * (1 + boost * night);
    }
    for (const g of kitGold) {
      g.emissive.set("#d99a32");
      g.emissiveIntensity = 0.75 * night;
    }
    if (ownLights) {
    hemi.intensity = 0.05 + 1.25 * daylight;
    hemi.color.set(daylight > 0.5 ? "#f2f5ff" : "#6f86c2");
    sun.intensity = 0.05 + 2.8 * daylight;
    sun.color.set(daylight > 0.5 ? "#fff4e2" : "#8fa6ff");
    }
    // reflections only: keep them modest so day stays crisp (no milky wash)
    ctx.scene.environmentIntensity = ownLights ? 0.05 + 0.95 * daylight : 0.04 + 0.32 * daylight;
    for (const w of kitWindows) {
      if (w.name === "Windows_Lit") {
        w.emissive.set("#ffae55"); // warm, saturated — lit, not blown out
        w.emissiveIntensity = 0.42 * night;
      }
      // by day glazing reflects the sky (concept 16: bright architecture), at night it goes dark
      w.color.copy(NIGHT_GLASS).lerp(DAY_GLASS, daylight);
      w.roughness = 0.25;
      w.metalness = 0.35;
    }
    pools.material.opacity = (mall ? 0.18 : 0.42) * night;
    pools.visible = night > 0.05;
    ground.waterMat.color.set(daylight > 0.5 ? "#1fa3c2" : "#0b3a57"); // clean saturated blue-teal
    ground.waterMat.emissive.set(daylight > 0.5 ? "#000000" : "#06283c");
    if (ownLights) ctx.renderer.shadowMap.enabled = quality === "high";
  }

  function fitShadow() {
    const { land } = L;
    const cx = (land.x0 + land.x1 + 1) / 2;
    const cz = (land.z0 + land.z1 + 1) / 2;
    const r = Math.max(land.x1 - land.x0, land.z1 - land.z0) / 2 + 2;
    sun.target.position.set(cx, 0, cz);
    sun.position.set(cx - 6, 12, cz - 3);
    const cam = sun.shadow.camera;
    cam.left = -r * 1.4;
    cam.right = r * 1.4;
    cam.top = r * 1.4;
    cam.bottom = -r * 1.4;
    cam.near = 1;
    cam.far = 40;
    cam.updateProjectionMatrix();
  }

  function signature(r: LiveRoom, b: ResolvedBuilding) {
    return JSON.stringify([b.style, b.baseFloors, b.facade, b.accent, b.signText, b.rooftop, !!b.logo, r.x, r.y]);
  }

  function rebuildAtlas(list: LiveRoom[]) {
    return atlas.layout(
      list.map((r) => {
        const b = tint(skyline(resolveBuilding(r.profile, r.netVotes), r.slug), ledOverride.get(r.slug));
        return { key: r.slug, signText: b.signText, led: b.facade, logo: b.logo };
      }),
    );
  }

  function place(r: LiveRoom, slots: ReturnType<typeof rebuildAtlas>, prev?: Entry) {
    const b = tint(skyline(resolveBuilding(r.profile, r.netVotes), r.slug), ledOverride.get(r.slug));
    const built = kit ? { body: new THREE.BoxGeometry(KIT.blockSize, 1, KIT.blockSize).translate(0, 0.5, 0), height: KIT.groundFloorHeight + b.floors * KIT.floorHeight + 0.3, topY: KIT.groundFloorHeight + b.floors * KIT.floorHeight } : buildBuilding(b, r.slug, null);
    const group = prev?.group ?? new THREE.Group();
    if (prev) {
      prev.body.geometry.dispose();
      group.clear();
    }
    void slots;
    group.name = r.slug;
    group.position.set(r.x + 0.5, 0.025, r.y + 0.5);
    if (mall) {
      const slot = cellToTerrace(r.x, r.y);
      const tier = terraceTier(r.netVotes);
      const h = storefrontHeight(tier);
      group.position.set(slot.position.x, slot.position.y + 0.012, (slot.box.z0 + slot.box.z1) / 2);
      const hb = new THREE.Mesh(new THREE.BoxGeometry(slot.width, h, slot.box.z1 - slot.box.z0).translate(0, h / 2, 0), hitMat);
      hb.userData.slug = r.slug;
      group.add(hb);
      group.visible = r.slug !== hidden;
      if (!prev) buildings.add(group);
      const e: Entry = { room: r, b, group, body: hb, top: slot.position.y + 0.012 + h - 0.025, sig: signature(r, b) + b.floors + "|" + tier, rise: null };
      entries.set(r.slug, e);
      return e;
    }
    const body = new THREE.Mesh(built.body, kit ? hitMat : cityMat);
    group.visible = r.slug !== hidden;
    if (kit) body.scale.y = built.height;
    body.castShadow = true;
    body.receiveShadow = true;
    body.userData.slug = r.slug;
    group.add(body);
    if (!prev) buildings.add(group);
    const rise = kit ? null : prev && b.floors !== prev.b.floors ? { from: (KIT.groundFloorHeight + prev.b.floors * KIT.floorHeight) / built.topY, t: 0 } : !prev && mountedReady ? { from: 0.02, t: 0 } : null;
    if (kit && mountedReady) {
      if (!prev) pendingFx.push({ slug: r.slug, mode: "build", from: 0 });
      else if (b.floors > prev.b.floors) pendingFx.push({ slug: r.slug, mode: "grow", from: prev.top });
    }
    const e: Entry = { room: r, b, group, body, top: built.height, sig: signature(r, b) + b.floors, rise };
    entries.set(r.slug, e);
    if (rise) startAnim();
    return e;
  }

  function separateHues(list: LiveRoom[]) {
    const led = new Map<string, string>();
    const hsl = { h: 0, s: 0, l: 0 };
    const cc = new THREE.Color();
    const sorted = [...list].sort((a, b) => a.x + a.y - (b.x + b.y));
    for (const r of sorted) {
      const b = skyline(resolveBuilding(r.profile, r.netVotes), r.slug);
      cc.set(b.facade).getHSL(hsl);
      // studios: the LED panels ARE the facade, never shift them. Others: at most one small step,
      // so the brand stays in its colour family (red -> red-orange), just distinguishable.
      if (hsl.s > 0.25 && b.style !== "studio") {
        const clash = sorted.some((o) => o !== r && led.has(o.slug) && Math.abs(o.x - r.x) <= 1 && Math.abs(o.y - r.y) <= 1 && hueDist(led.get(o.slug)!, hsl.h) < 0.035);
        if (clash) hsl.h = (hsl.h + 0.045) % 1;
        // stronger saturation for visibility
        cc.setHSL(hsl.h, Math.min(1, hsl.s * 1.15 + 0.05), Math.min(0.62, Math.max(0.42, hsl.l)));
      }
      led.set(r.slug, "#" + cc.getHexString());
    }
    return led;
  }
  let ledOverride = new Map<string, string>();

  function sync(list: LiveRoom[], force = false) {
    ledOverride = separateHues(list);
    const slots = rebuildAtlas(list);
    const seen = new Set<string>();
    for (const r of list) {
      seen.add(r.slug);
      const prev = entries.get(r.slug);
      const b = tint(skyline(resolveBuilding(r.profile, r.netVotes), r.slug), ledOverride.get(r.slug));
      const sig = signature(r, b) + b.floors;
      if (!prev || force || prev.sig !== sig) place(r, slots, prev);
      else prev.room = r;
    }
    for (const [slug, e] of entries)
      if (!seen.has(slug)) {
        e.body.geometry.dispose();
        buildings.remove(e.group);
        entries.delete(slug);
      }
    rebuildDecals(slots);
  }

  // ---------------------------------------------------------------- terrace mall storefronts
  const sfKit = createStorefrontKit(cityMat, ctx.requestRender, ctx.renderer.capabilities.getMaxAnisotropy(), ctx.renderer);
  const storefronts = new Map<number, { out: StorefrontOutput; key: string; slug: string | null; slot: TerraceSlot; tier?: number }>();
  /** run the construction / growth sequence on a storefront (clip reveal, beam, sparks); returns ms */
  function startStorefrontFx(slug: string, mode: "build" | "grow", from?: number): number {
    // the host asks again (construct) while the update already started this build: let it run
    const cur = fx.get(slug);
    if (cur && mall && mode === "build" && cur.c instanceof StoreBuild && cur.c.group.name === "store-build") return Math.round(cur.c.remainingMs());
    if (cur) finishFx(slug);
    const s = [...storefronts.values()].find((x) => x.slug === slug);
    if (!s) return 0;
    const obj = s.out.object as THREE.Object3D;
    const room = rooms.find((r) => r.slug === slug);
    const brand = room?.profile.brand?.primary ?? "#F2C06B";
    const q = editor ? "low" : quality;
    if (mall) {
      // grow: the storefront stays put and plays its own tier animation; a gold sweep rides up the facade
      // build: hoarding + scaffold, bottom-up build behind it, the sign lights up; the plaza stage welcomes them
      if (mode === "build") storefrontLayer.remove(obj);
      const c = new StoreBuild(obj, s.slot, s.out.topY, brand, room?.profile.name ?? slug, q, mode, from);
      fx.set(slug, { c, owned: [] });
      root.add(c.group);
      if (mode === "build" && room) {
        mallExtras?.plaza.setStageMessage(`Welcome ${room.profile.name}`, "New neighbor moved in");
        clearTimeout(stageTimer);
        stageTimer = window.setTimeout(() => mallExtras?.plaza.setStageMessage("TRIBE CENTER", "Launch nights · new neighbours welcome"), 20_000);
      }
      startAnim();
      return Math.round((mode === "grow" ? 1.2 : q === "low" ? 1.2 : 4.2) * 1000);
    }
    storefrontLayer.remove(obj);
    fx.get(slug)?.c.dispose();
    const c = new Construction(obj, s.slot.position.x, (s.slot.box.z0 + s.slot.box.z1) / 2, s.out.topY, Math.max(1, Math.round((s.out.topY - s.slot.position.y) / 0.3)), brand, editor ? "low" : quality, from ?? s.slot.position.y, mode);
    fx.set(slug, { c, owned: [] });
    root.add(c.group);
    startAnim();
    return Math.round((editor || quality === "low" ? (mode === "grow" ? 1.1 : 0.8) : mode === "grow" ? 1.1 : 3.5) * 1000);
  }
  let stageTimer = 0;
  const storefrontLayer = new THREE.Group();
  storefrontLayer.name = "storefronts";
  root.add(storefrontLayer);
  // T-8: one draw call per shared material across all storefronts (originals stay for picking)
  // storefronts: T-2 merges them per material at the source ('storefronts-batched' under the scene) and hides
  // the per-store meshes; T-8's batchStatic must NOT re-merge this layer (double geometry, broken door picking)
  // T-8: storefronts are merged per material at the source (T-2's StoreBatcher); a store coming or going
  // re-bakes the static shadow map
  const sfShadows = watchShadowCasters(storefrontLayer);
  function rebuildStorefronts() {
    if (!mall) return;
    const byslug = new Map(rooms.map((r) => [r.slug, r]));
    const seen = new Set<number>();
    const render = storefrontRenderer();
    for (const { slot: raw, slug } of terraceSlots(rooms)) {
      const room = slug ? (byslug.get(slug) ?? null) : null;
      const slot = withSponsor(raw, !!slug && sponsored.has(slug));
      const tier = room ? terraceTier(room.netVotes) : 1;
      seen.add(slot.order);
      const key = JSON.stringify([slot.premium, slug, tier, room?.profile.name, room?.profile.brand, room?.profile.building?.signText, room?.artUrl, quality, slug === hidden]);
      const prev = storefronts.get(slot.order);
      if (prev?.key === key) continue;
      // live construction: a new neighbour moved in (available -> room), or the storefront grew a tier
      const fxMode: "build" | "grow" | null = !mountedReady || !slug ? null : !prev || !prev.slug ? "build" : prev.slug === slug && tier > (prev.tier ?? 1) ? "grow" : null;
      const fromY = prev && fxMode === "grow" ? prev.out.topY : slot.position.y;
      if (prev) {
        storefrontLayer.remove(prev.out.object as THREE.Object3D);
        prev.out.dispose();
      }
      let out: StorefrontOutput;
      try {
        out = render(sfKit, { slot, room, tier, quality, daylight });
      } catch (err) {
        console.warn("[city3d] storefront renderer failed, using fallback", err);
        out = fallbackStorefront(sfKit, { slot, room, tier, quality, daylight });
      }
      const obj = out.object as THREE.Object3D;
      obj.visible = !slug || slug !== hidden;
      storefrontLayer.add(obj);
      storefronts.set(slot.order, { out, key, slug, slot, tier });
      if (fxMode && slug) startStorefrontFx(slug, fxMode, fromY);
    }
    for (const [k, s] of storefronts)
      if (!seen.has(k)) {
        storefrontLayer.remove(s.out.object as THREE.Object3D);
        s.out.dispose();
        storefronts.delete(k);
      }
    ctx.requestRender();
  }
  const storefrontOf = (slug: string) => [...storefronts.values()].find((s) => s.slug === slug) ?? null;

  function rebuildKit(slots: ReturnType<typeof rebuildAtlas>) {
    if (!kit || mall) return;
    if (kitGroup) {
      root.remove(kitGroup);
      kitGroup.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      kitOwned.forEach((m) => m.dispose());
    }
    const animating = new Set([...fx.keys(), ...pendingFx.map((x) => x.slug)]);
    const list = [...entries.values()].filter((e) => e.room.slug !== hidden && !animating.has(e.room.slug)).map((e) => ({ slug: e.room.slug, b: e.b, pos: e.group.position.clone(), slot: slots.get(e.room.slug) ?? null }));
    const out = buildKitCity(kit, list, uniforms, decalMat, ledMat);
    kitGroup = out.group;
    kitOwned = out.materials;
    root.add(kitGroup);
    for (const [slug, h] of out.heights) {
      const e = entries.get(slug);
      if (!e) continue;
      e.top = h;
      e.body.scale.y = h;
    }
    while (pendingFx.length) {
      const job = pendingFx.shift()!;
      const e = entries.get(job.slug);
      if (!e) continue;
      fx.get(job.slug)?.c.dispose();
      const one = buildKitCity(kit, [{ slug: job.slug, b: e.b, pos: e.group.position.clone(), slot: slots.get(job.slug) ?? null }], uniforms, decalMat, ledMat);
      const h = one.heights.get(job.slug) ?? e.top;
      e.top = h;
      e.body.scale.y = h;
      const c = new Construction(one.group, e.group.position.x, e.group.position.z, 0.025 + h, e.b.floors, e.b.led ?? e.b.facade, editor ? "low" : quality, job.from, job.mode);
      fx.set(job.slug, { c, owned: one.materials });
      root.add(c.group);
      startAnim();
    }
  }
  function finishFx(slug: string) {
    const f = fx.get(slug);
    if (!f) return;
    if (mall) {
      root.remove(f.c.group);
      f.c.dispose();
      fx.delete(slug);
      if (f.c.group.name === "store-grow") return ctx.requestRender();
      const s = [...storefronts.values()].find((x) => x.slug === slug);
      if (s) {
        s.out.dispose();
        storefronts.delete(s.slot.order);
      }
      const ready = mountedReady;
      mountedReady = false; // re-render without re-triggering the sequence
      rebuildStorefronts();
      mountedReady = ready;
      return;
    }
    root.remove(f.c.group);
    f.c.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    f.c.dispose();
    f.owned.forEach((m) => m.dispose());
    fx.delete(slug);
    rebuildKit(lastSlots);
  }

  // ---------------------------------------------------------------- library extras (lazy packs)
  let extras: THREE.Group | null = null;
  function rebuildExtras() {
    if (!kit || !kit.loaded.size || mall) return;
    if (extras) {
      root.remove(extras);
      extras.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    }
    const list = [...entries.values()].filter((e) => e.room.slug !== hidden).map((e) => ({ slug: e.room.slug, x: e.room.x, z: e.room.y, top: 0.025 + e.top }));
    extras = buildExtras(kit, L, list, editor ? "low" : quality);
    root.add(extras);
  }
  function collectEmissive() {
    kit?.root.traverse((o) => {
      const mm = (o as THREE.Mesh).material;
      for (const x of Array.isArray(mm) ? mm : mm ? [mm] : []) {
        const s = x as THREE.MeshStandardMaterial;
        if (!s.isMeshStandardMaterial) continue;
        if (x.name.startsWith("E_") && !kitEmissive.includes(s)) kitEmissive.push(s);
        if (x.name === "M_gold" && !kitGold.includes(s)) kitGold.push(s);
      }
    });
  }
  function collectWindows() {
    collectEmissive();
    kit?.root.traverse((o) => {
      const mm = (o as THREE.Mesh).material;
      for (const x of Array.isArray(mm) ? mm : mm ? [mm] : []) if ((x.name === "Windows_Lit" || x.name === "M_tile_glass") && !kitWindows.includes(x as THREE.MeshStandardMaterial)) kitWindows.push(x as THREE.MeshStandardMaterial);
    });
  }
  function rebuildLife() {
    root.remove(life.group);
    life.dispose();
    life = new CityLife(L, cityMat, editor ? "low" : quality, brandColours(rooms), kit);
    root.add(life.group);
  }

  sync(rooms);
  mountedReady = true;
  if (mall && !editor) mallExtras = mountMallExtras(root, rooms, { quality, daylight, camera: ctx.camera, renderer: ctx.renderer, requestRender: ctx.requestRender, wake: () => wantsFrames() && startAnim() });
  fitShadow();
  // first frame uses the kit; the library packs stream in afterwards and upgrade the city in place
  if (kit)
    void kit.ensure(EXTRA_PACKS).then(() => {
      if (disposed) return;
      collectWindows();
      applyDaylight();
      if (kit.loaded.has("styles")) rebuildKit(lastSlots);
      rebuildExtras();
      rebuildLife();
      if (wantsFrames()) startAnim();
      ctx.requestRender();
    });
  collectEmissive();
  applyDaylight();

  // ---------------------------------------------------------------- animation
  let elapsed = 0;
  let slowDt = 1 / 60;
  let lifeAcc = 0;
  let unFrame: (() => void) | null = null;
  /** a storefront renderer is mid-animation (T-2: root.userData.animating while a tier grows) */
  function storefrontsAnimating() {
    if (!mall) return false;
    for (const s of storefronts.values()) if ((s.out.object as THREE.Object3D).userData.animating) return true;
    return false;
  }
  function wantsFrames() {
    return storefrontsAnimating() || (life.animated && quality !== "low") || (!!ground.animated && quality !== "low") || !!spaces?.animated || fx.size > 0 || [...entries.values()].some((e) => e.rise) || !!mallExtras?.busy;
  }
  function frame(dt: number) {
    dt = Math.min(dt, 0.1);
    elapsed += dt;
    uniforms.uTime.value = elapsed;
    // adaptive: on slow machines (smoothed frame > 20 ms) traffic updates at 30 Hz, not every frame
    slowDt = slowDt * 0.9 + dt * 0.1;
    lifeAcc += dt;
    if (quality !== "low" && (slowDt < 0.02 || lifeAcc >= 1 / 30)) {
      life.update(lifeAcc);
      lifeAcc = 0;
    }
    for (const [slug, f] of fx) if (f.c.update(dt)) finishFx(slug);
    if (mall) for (const s of storefronts.values()) if (s.out.update && (s.out.object as THREE.Object3D).userData.animating !== false) s.out.update(dt, elapsed);
    mallExtras?.tick(dt, elapsed);
    for (const e of entries.values()) {
      if (!e.rise) continue;
      e.rise.t = Math.min(1, e.rise.t + dt / 1.1);
      const k = 1 - Math.pow(1 - e.rise.t, 3);
      e.group.scale.y = e.rise.from + (1 - e.rise.from) * k;
      if (e.rise.t >= 1) {
        e.group.scale.y = 1;
        e.rise = null;
      }
    }
    if (!wantsFrames()) stopAnim();
  }
  let hiddenOff: (() => void) | null = null;
  function startAnim() {
    if (unFrame || !ctx.onFrame) {
      ctx.requestRender();
      return;
    }
    unFrame = ctx.onFrame(frame);
    ctx.setAnimating?.(true);
  }
  function stopAnim() {
    unFrame?.();
    unFrame = null;
    ctx.setAnimating?.(false);
    ctx.requestRender();
  }
  if (typeof document !== "undefined") {
    const onVis = () => (document.hidden ? stopAnim() : wantsFrames() && startAnim());
    document.addEventListener("visibilitychange", onVis);
    hiddenOff = () => document.removeEventListener("visibilitychange", onVis);
  }
  if (wantsFrames()) startAnim();
  ctx.requestRender();
  let offSettings: (() => void) | null = null;

  // ---------------------------------------------------------------- picking
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  const handle: CityHandle = {
    layout: mall ? "mall" : "streets",
    anchorOf(slug) {
      if (!mall) return null;
      const s = storefrontOf(slug);
      if (!s) return null;
      return { sign: { x: s.slot.position.x, y: s.out.topY, z: s.slot.box.z1 }, floor: { x: s.slot.position.x, y: s.slot.position.y, z: (s.slot.box.z0 + s.slot.box.z1) / 2 } };
    },
    bounds: () => terraceBounds(rooms),
    frame: () => (mall ? terraceFrame(rooms) : null),
    stageScreen: () => {
      const s = adAnchors(rooms, levelCount(rooms)).find((x) => x.kind === "stage_wall")!;
      return { center: s.center, width: s.width, height: s.height, facing: "+x" as const };
    },
    adAnchors: () => adAnchors(rooms, levelCount(rooms)),
    setSponsored(slugs) {
      sponsored = new Set(slugs);
      rebuildStorefronts();
    },
    slotOf: (slug) => storefrontOf(slug)?.slot ?? null,
    doorOf: (slug) => (storefrontOf(slug)?.out as (StorefrontOutput & { door?: StoreDoor }) | undefined)?.door ?? null,
    update(list) {
      const cellsChanged = list.length !== rooms.length || list.some((r, i) => rooms[i]?.x !== r.x || rooms[i]?.y !== r.y);
      rooms = list;
      if (cellsChanged) {
        root.remove(ground.group, life.group);
        ground.dispose();
        life.dispose();
        L = mall ? terraceLayout(list) : layout(list);
        ground = mall ? buildTerraces(list, L, cityMat, kit, uniforms, quality) : buildGround(L, cityMat, quality, kit);
        life = new CityLife(L, cityMat, editor ? "low" : quality, brandColours(list), kit);
        root.add(ground.group, life.group);
        fitShadow();
        applyDaylight();
      }
      sync(list);
      rebuildExtras();
      mallExtras?.update(list);
      if (wantsFrames()) startAnim();
      ctx.requestRender();
    },
    pick(x, y) {
      ndc.set(x, y);
      ray.setFromCamera(ndc, ctx.camera);
      // mall ads first: a sponsor screen picks its brand's store (the host opens it), "Advertise here" picks nothing
      const ad = mallExtras?.pickAd(ray);
      if (ad) return ad.slug;
      if (spaces?.screens.length) {
        const sh = ray.intersectObjects(spaces.screens, false)[0];
        if (sh) {
          const d = sh.object.userData as { slug: string; screenId: string };
          screenClick(d.slug, d.screenId);
          return d.slug;
        }
      }
      const hits = ray.intersectObjects(
        [...entries.values()].map((e) => e.body),
        false,
      );
      return (hits[0]?.object.userData.slug as string | undefined) ?? null;
    },
    buildingTopY(slug) {
      if (mall) {
        const s = storefrontOf(slug);
        if (s) return s.out.topY;
        const r = rooms.find((x) => x.slug === slug);
        return r ? storefrontTopY(cellToTerrace(r.x, r.y), terraceTier(r.netVotes)) : 0;
      }
      const e = entries.get(slug);
      return e ? 0.025 + e.top * e.group.scale.y : 0;
    },
    buildingTopStagePx(slug) {
      const e = entries.get(slug);
      if (!e) return null;
      return worldToStagePx(e.group.position.x, 0.025 + e.top, e.group.position.z);
    },
    focus(slug) {
      if (slug === hidden) return;
      hidden = slug;
      handle.hover(null);
      for (const e of entries.values()) e.group.visible = e.room.slug !== hidden;
      if (kit) rebuildKit(lastSlots);
      rebuildPools();
      rebuildSpaces();
      rebuildExtras();
      rebuildStorefronts();
      ctx.requestRender();
    },
    hover(slug) {
      if (mall) {
        for (const s of storefronts.values()) {
          // lift relative to the unit's own level (renderers place the object at slot.position.y)
          const o = s.out.object as THREE.Object3D;
          o.userData.baseY ??= o.position.y;
          o.position.y = (o.userData.baseY as number) + (s.slug && s.slug === slug ? 0.04 : 0);
        }
        ctx.requestRender();
        return;
      }
      if (hoverState?.slug === slug) return;
      if (focusMesh) {
        root.remove(focusMesh);
        focusMesh.geometry.dispose();
        (focusMesh.material as THREE.Material).dispose();
        focusMesh = null;
      }
      if (hoverState) {
        root.remove(hoverState.group);
        hoverState.group.traverse((o) => (o as THREE.Mesh).geometry !== undefined && !(o as THREE.Mesh).userData.shared && (o as THREE.Mesh).geometry.dispose());
        hoverState.dispose();
        hoverState.owned.forEach((m) => m.dispose());
        const prevE = entries.get(hoverState.slug);
        if (prevE) prevE.group.visible = prevE.room.slug !== hidden;
        hoverState = null;
      }
      const e = slug ? entries.get(slug) : null;
      if (!e || fx.has(e.room.slug)) {
        ctx.requestRender();
        return;
      }
      let copy: THREE.Object3D;
      let owned: THREE.Material[] = [];
      if (kit) {
        const one = buildKitCity(kit, [{ slug: e.room.slug, b: e.b, pos: e.group.position.clone(), slot: lastSlots.get(e.room.slug) ?? null }], uniforms, decalMat, ledMat);
        copy = one.group;
        owned = one.materials;
      } else {
        const m = new THREE.Mesh(e.body.geometry, cityMat);
        m.userData.shared = true;
        m.position.copy(e.group.position);
        copy = m;
      }
      const rig = hoverRig(copy, e.b.led ?? e.b.facade);
      hoverState = { slug: e.room.slug, group: rig.group, dispose: rig.dispose, owned };
      if (!kit) e.group.visible = false;
      root.add(rig.group);
      ctx.requestRender();
    },
    construct(slug) {
      if (!mall) return 0;
      return startStorefrontFx(slug, "build");
    },
    skipConstruction() {
      for (const f of fx.values()) f.c.skip();
      ctx.requestRender();
    },
    unfocus() {
      handle.focus(null);
    },
    plotToWorld(slug, x, z) {
      const e = entries.get(slug);
      return e ? new THREE.Vector3(e.room.x + x, 0.025, e.room.y + z) : null;
    },
    pickPlot(x, y) {
      ndc.set(x, y);
      ray.setFromCamera(ndc, ctx.camera);
      const hit = new THREE.Vector3();
      if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.025), hit)) return null;
      const gx = Math.floor(hit.x);
      const gz = Math.floor(hit.z);
      const e = [...entries.values()].find((v) => v.room.x === gx && v.room.y === gz);
      return { slug: e?.room.slug ?? null, x: hit.x - gx, z: hit.z - gz, world: hit };
    },
    mallExtras: () => mallExtras,
    click(x, y) {
      ndc.set(x, y);
      ray.setFromCamera(ndc, ctx.camera);
      return mallExtras?.click(ray) ?? false;
    },
    setDaylight(d) {
      daylight = Math.max(0, Math.min(1, d));
      mallExtras?.setDaylight(daylight);
      applyDaylight();
      ctx.requestRender();
    },
    setQuality(q) {
      if (q === quality) return;
      quality = q;
      mallExtras?.setQuality(q);
      uniforms.uPulse.value = q === "low" ? 0 : 1;
      sun.castShadow = q === "high";
      root.remove(ground.group, life.group);
      ground.dispose();
      life.dispose();
      ground = mall ? buildTerraces(rooms, L, cityMat, kit, uniforms, q) : buildGround(L, cityMat, q, kit);
      life = new CityLife(L, cityMat, editor ? "low" : q, brandColours(rooms), kit);
      root.add(ground.group, life.group);
      rebuildExtras();
      applyDaylight();
      if (wantsFrames()) startAnim();
      else stopAnim();
      ctx.requestRender();
    },
    dispose() {
      disposed = true;
      mallExtras?.dispose();
      offSettings?.();
      sfShadows();
      for (const s of storefronts.values()) s.out.dispose();
      sfKit.dispose();
      extras?.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      if (spaces) {
        root.remove(spaces.group);
        spaces.dispose();
      }
      stopAnim();
      hiddenOff?.();
      handle.unfocus();
      for (const e of entries.values()) e.body.geometry.dispose();
      decalMesh.geometry.dispose();
      pools.geometry.dispose();
      (pools.material as THREE.Material).dispose();
      poolTex.dispose();
      ground.dispose();
      life.dispose();
      cityMat.dispose();
      ledMat.dispose();
      hitMat.dispose();
      kitGroup?.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      kitOwned.forEach((m) => m.dispose());
      decalMat.dispose();
      atlas.dispose();
      if (pmremTarget) {
        if (ctx.scene.environment === pmremTarget.texture) ctx.scene.environment = null;
        pmremTarget.dispose();
      }
      ctx.scene.remove(root);
    },
  };
  offSettings = ctx.onSettings?.((s) => {
    if (s.quality !== quality) handle.setQuality(s.quality);
    if (s.daylight !== daylight) handle.setDaylight(s.daylight);
  }) ?? null;
  return handle;
}

function brandColours(rooms: LiveRoom[]): string[] {
  const c = rooms.map((r) => r.profile.brand?.primary).filter(Boolean) as string[];
  return c.length ? c : ["#72C6BD", "#F2C06B"];
}

export { PPU_Y };

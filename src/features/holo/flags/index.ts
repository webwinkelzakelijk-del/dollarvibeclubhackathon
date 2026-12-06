/**
 * FLAGS — a brand flag on every brand building's roof, with real cloth up close.
 *
 *   import { mountFlags } from "@/features/holo/flags";
 *   const flags = mountFlags(map.layer("flags"), { rooms, tier, map, blocks, billboards, viewport, reducedMotion });
 *   flags.update(rooms) next to blocks.update · flags.hover(slug) next to blocks.hover · flags.setTier(t) · flags.dispose()
 *
 * Draw calls: 2 for all flags (instanced cloth + instanced poles, one atlas for every flag face). The ~6 nearest
 * visible flags run a 16 x 10 Verlet cloth at a fixed 30 Hz step (interpolated, positions + normals uploaded as
 * one small float texture); every other flag is a vertex-shader wave. Tiers 0-1: static flags, no simulation.
 *
 * NEVER BLOCKS ANYTHING (Kevin): the pole stands on the BACK roof corner on the downwind side, the cloth blows
 * sideways and away from the camera, and on every camera settle a screen-space pass (./declutter) moves / shortens /
 * fades (25 %) / hides any flag that would touch a rooftop sign, a name label, a billboard screen or another flag.
 * Hidden during room views and when the camera is close to the building; never pickable.
 */
import * as THREE from "three";
import type { LiveRoom } from "@/lib/rooms";
import { CLOTH_FRAG, CLOTH_VERT, POLE_FRAG, POLE_VERT } from "./shaders";
import { Cloth, NP, NX, NY } from "./cloth";
import { ATLAS_COLS, HEM_U, atlasRows, drawFlagAtlas, logoLuminance, type FaceItem } from "./atlas";
import { resolveFlag, type ResolvedFlag } from "./palette";
import { CROWN_H, buildingStyle } from "../blocks/layout";
import { shopBand } from "../blocks/storefront/kit";
import { behindSign, decide, emptyRect, grow, overlapArea, type Obstacle, type Rect } from "./declutter";

export type Tier = 0 | 1 | 2 | 3 | 4;
type P3 = { x: number; y: number; z: number };

/** what the flags need from the map engine (HoloMap) */
export type FlagsMap = {
  camera: () => THREE.Camera;
  requestRender: () => void;
  setAnimating: (on: boolean) => void;
  onFrame: (cb: (dt: number, t: number) => void) => () => void;
  onCamera: (cb: (s: { settled: boolean; zoom: number }) => void) => () => void;
  cellSize: number;
  camera3?: { flyTo: (target: P3, o?: { distance?: number; tilt?: number; ms?: number }) => Promise<void>; setState?: (s: unknown, o?: { ms?: number }) => Promise<void> };
};
/** what the flags need from the blocks layer (C-2) */
export type FlagsBlocks = {
  info: (slug: string) => { slug: string; base: P3; top: P3; w: number; d: number; h: number; gold: boolean } | null;
  labelAnchor: (slug: string) => { x: number; y: number } | null;
  readonly focused: string | null;
  /** blocks declutter: which name label / rooftop sign is really on screen (absent = assume all are) */
  labelShown?: (slug: string) => { label: boolean; sign: boolean; fascia: boolean };
};
/** C-5 billboards (optional): the slots, for "never cover a screen" */
export type FlagsBillboards = { slots: () => readonly { x: number; y: number; z: number; yaw: number; w: number; h: number }[] };

export type FlagsOptions = {
  rooms: LiveRoom[];
  tier: Tier;
  map: FlagsMap;
  blocks: FlagsBlocks;
  billboards?: FlagsBillboards | null;
  viewport: () => { width: number; height: number };
  reducedMotion?: boolean;
};

export type FlagAudit = {
  camera: { x: number; y: number; z: number };
  flags: { slug: string; alpha: number; rect: Rect | null; depth: number; corner: number; short: boolean; sim: boolean }[];
  obstacles: Obstacle[];
  /** visible (alpha >= 0.5) flags touching a sign / label / billboard / other visible flag */
  overlaps: { slug: string; with: string; kind: string; px: number }[];
};

export type FlagsHandle = {
  update: (rooms: LiveRoom[]) => void;
  hover: (slug: string | null) => void;
  setTier: (t: Tier) => void;
  setBillboards: (bb: FlagsBillboards | null) => void;
  /** re-run placement now (host: after a room view closes, a resize, …) */
  relayout: () => void;
  /** e2e / dev probe */
  audit: () => FlagAudit;
  /** e2e / dev: fly the camera to a brand's flag (distance in metres) */
  look: (slug: string, distance?: number) => Promise<void>;
  /** e2e: put the camera at an exact pose (ground target x/z, distance, heading in degrees) */
  pose: (s: { x: number; z: number; dist: number; heading?: number }) => Promise<void>;
  stats: () => { flags: number; visible: number; faded: number; sim: number; drawCalls: number; places: number; writes: number; fades: number; hoverTicks: number; fading: boolean };
  dispose: () => void;
};

const MAX_FLAGS = 64;
const SIM_MAX: Record<Tier, number> = { 0: 0, 1: 0, 2: 4, 3: 6, 4: 6 };
/** fallbacks for the blocks layer's sign / label zoom LOD (metres-per-CSS-px x 1000 at the focus); the live values
 *  are read from C-2's label material ("holo-blocks:labels" uSignNear / uMidFar / uPx / uFocusDist) so they never drift */
const SIGN_NEAR = 250;
const MID_FAR = 1100;

type F = {
  slug: string;
  room: LiveRoom;
  slot: number;
  flag: ResolvedFlag;
  key: string;
  // placement (world)
  foot: THREE.Vector3;
  poleH: number;
  H: number;
  corner: number;
  short: boolean;
  /** body top y used at placement (hover lift is added on top) */
  roofY: number;
  lift: number;
  alpha: number;
  alphaTo: number;
  rect: Rect | null;
  sim: number; // -1 or sim slot
  /** nearest view depth of the flag's swept volume (audit: a flag behind an opaque sign does not block it) */
  depth: number;
  seed: number;
  bornAt: number;
};

const seedOf = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10007) / 10007;
};
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

export function poleGeometry(): THREE.InstancedBufferGeometry {
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
  cyl.translate(0, 0.5, 0);
  const ball = new THREE.IcosahedronGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  const pos: number[] = [], nrm: number[] = [], part: number[] = [], idx: number[] = [];
  const add = (src: THREE.BufferGeometry, p: number) => {
    const s = src.index ? src : src;
    const o = pos.length / 3;
    const P = s.getAttribute("position"), N = s.getAttribute("normal");
    for (let i = 0; i < P.count; i++) {
      pos.push(P.getX(i), P.getY(i), P.getZ(i));
      nrm.push(N.getX(i), N.getY(i), N.getZ(i));
      part.push(p);
    }
    if (s.index) for (let i = 0; i < s.index.count; i++) idx.push(o + s.index.getX(i));
    else for (let i = 0; i < P.count; i++) idx.push(o + i);
  };
  add(cyl, 0);
  add(ball, 1);
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute("aPart", new THREE.Float32BufferAttribute(part, 1));
  g.setIndex(idx);
  cyl.dispose();
  ball.dispose();
  return g;
}

export function clothGeometry(): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  const pos = new Float32Array(NP * 3), grid = new Float32Array(NP * 2), ids = new Float32Array(NP);
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      pos[k * 3] = i / (NX - 1);
      pos[k * 3 + 1] = -j / (NY - 1);
      grid[k * 2] = i / (NX - 1);
      grid[k * 2 + 1] = j / (NY - 1);
      ids[k] = k;
    }
  const idx: number[] = [];
  for (let j = 0; j < NY - 1; j++)
    for (let i = 0; i < NX - 1; i++) {
      const a = j * NX + i, b = (j + 1) * NX + i, c = (j + 1) * NX + i + 1, d = j * NX + i + 1;
      idx.push(a, b, d, b, c, d);
    }
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aG", new THREE.BufferAttribute(grid, 2));
  g.setAttribute("aIdx", new THREE.BufferAttribute(ids, 1));
  g.setIndex(idx);
  return g;
}

export function mountFlags(layerRoot: THREE.Object3D, opts: FlagsOptions): FlagsHandle {
  const { map, blocks } = opts;
  const cell = map.cellSize || 40;
  let tier: Tier = opts.tier;
  let billboards = opts.billboards ?? null;
  const reduced = !!opts.reducedMotion;
  const shared = (layerRoot.userData?.holoShared ?? {}) as Record<string, THREE.IUniform | undefined>;
  const reveal = (shared.uReveal as THREE.IUniform<number> | undefined) ?? { value: 1 };
  const dayU = (shared.uDayLight as THREE.IUniform<THREE.Vector4> | undefined) ?? { value: new THREE.Vector4(0, 0, 1, 1) };
  const sunU = (shared.uSunDir as THREE.IUniform<THREE.Vector3> | undefined) ?? { value: new THREE.Vector3(-0.55, 0.7, -0.45).normalize() };
  const cloudWind = shared.uCloudWind as THREE.IUniform<THREE.Vector4> | undefined;

  /** every frame the flags ask for goes through here (probe: stats().renders / lastRenderWhy) */
  let inFrame = false;
  const rr = () => {
    if (inFrame) return; // placing inside a frame the map is drawing anyway: it shows in this very frame
    dbg.renders++;
    dbg.lastRenderAt = Math.round(now());
    map.requestRender();
  };
  const root = new THREE.Group();
  root.name = "holo-flags";
  layerRoot.add(root);

  /* ---------------------------------------------------------------- shared uniforms */
  const gain = { value: tier >= 2 ? 0.84 : 1 };
  const vis = { value: 1 };
  const nearHide = { value: new THREE.Vector2(cell * 1.1, cell * 2.2) };
  const viewportH = { value: opts.viewport().height || 900 };
  const wind = { value: new THREE.Vector4(1, 0, 1, 0) };
  const flagTime = { value: 0 };
  const cream = { value: new THREE.Color("#F4F1E9") };
  const gold = { value: new THREE.Color("#F2C06B") };

  /* ---------------------------------------------------------------- atlas */
  const atlasCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  const atlasTex = atlasCanvas ? new THREE.CanvasTexture(atlasCanvas) : new THREE.Texture();
  atlasTex.colorSpace = THREE.SRGBColorSpace;
  atlasTex.anisotropy = 4;
  atlasTex.generateMipmaps = true;
  atlasTex.minFilter = THREE.LinearMipmapLinearFilter;

  /* ---------------------------------------------------------------- sim texture */
  const simMax = 6;
  const simData = new Float32Array(NP * 4 * simMax * 2);
  const simTex = new THREE.DataTexture(simData, NP, simMax * 2, THREE.RGBAFormat, THREE.FloatType);
  simTex.minFilter = simTex.magFilter = THREE.NearestFilter;
  simTex.needsUpdate = true;
  const cloths: (Cloth | null)[] = new Array(simMax).fill(null);
  const simOwner: (F | null)[] = new Array(simMax).fill(null);
  const simPos = new Float32Array(NP * 4);
  const simNrm = new Float32Array(NP * 4);

  /* ---------------------------------------------------------------- materials + meshes */
  const clothMat = new THREE.ShaderMaterial({
    vertexShader: CLOTH_VERT,
    fragmentShader: CLOTH_FRAG,
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
    uniforms: {
      uSim: { value: simTex },
      uSimSize: { value: new THREE.Vector2(NP, simMax * 2) },
      uWind: wind,
      uFlagTime: flagTime,
      uVis: vis,
      uReveal: reveal,
      uNearHide: nearHide,
      uMap: { value: atlasTex },
      uRows: { value: 1 },
      uCols: { value: ATLAS_COLS },
      uHemU: { value: HEM_U },
      uDay: dayU,
      uSun: sunU,
      uCream: cream,
      uGold: gold,
      uGain: gain,
      uFlat: { value: tier <= 1 ? 1 : 0 },
    },
  });
  const poleMat = new THREE.ShaderMaterial({
    vertexShader: POLE_VERT,
    fragmentShader: POLE_FRAG,
    transparent: true,
    depthWrite: true,
    uniforms: { uVis: vis, uReveal: reveal, uViewportH: viewportH, uNearHide: nearHide, uCream: cream, uGold: gold, uDay: dayU, uGain: gain },
  });

  const clothGeo = clothGeometry();
  const aPole = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FLAGS * 4), 4);
  const aFlag = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FLAGS * 4), 4);
  aPole.setUsage(THREE.DynamicDrawUsage);
  aFlag.setUsage(THREE.DynamicDrawUsage);
  clothGeo.setAttribute("aPole", aPole);
  clothGeo.setAttribute("aFlag", aFlag);
  clothGeo.instanceCount = 0;
  const poleGeo = poleGeometry();
  const aBase = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FLAGS * 4), 4);
  const aPoleV = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FLAGS * 4), 4);
  aBase.setUsage(THREE.DynamicDrawUsage);
  aPoleV.setUsage(THREE.DynamicDrawUsage);
  poleGeo.setAttribute("aBase", aBase);
  poleGeo.setAttribute("aPoleV", aPoleV);
  poleGeo.instanceCount = 0;

  const clothMesh = new THREE.Mesh(clothGeo, clothMat);
  const poleMesh = new THREE.Mesh(poleGeo, poleMat);
  for (const m of [clothMesh, poleMesh]) {
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    // drawn before the rooftop signs (4) and name labels (5): a sign / label in front always paints over a flag
    m.renderOrder = 3;
    m.raycast = () => {}; // never pickable
  }
  clothMesh.name = "holo-flags:cloth";
  poleMesh.name = "holo-flags:poles";
  root.add(poleMesh, clothMesh);

  /* ---------------------------------------------------------------- state */
  let flags: F[] = [];
  const bySlug = new Map<string, F>();
  const logos = new Map<string, { img: HTMLImageElement | null; lum: number | null }>();
  let disposed = false;

  // Kevin: readable at the home zoom -> 1.5x linear (2.25x cloth area) over FLAGS 1-6 (cloth 9 x 14.4 m, pole 24 m)
  const flagH = () => cell * 0.225;
  // pole heights by preference: tall (close / far views), short, low (cloth just under a mid-zoom name label), stub
  // (the cloth just above the roof: under the shown name labels of the brands behind, above its own fascia)
  const POLE_LEVELS = [0.6, 0.45, 0.34, 0.25];
  const poleHFor = (level: number) => cell * POLE_LEVELS[level];
  const POLE_R = 0.24;

  function build(rooms: LiveRoom[]) {
    const old = bySlug;
    const next: F[] = [];
    const list = rooms.slice(0, MAX_FLAGS);
    list.forEach((room, i) => {
      const flag = resolveFlag(room.profile as Parameters<typeof resolveFlag>[0]);
      const key = JSON.stringify(flag);
      const prev = old.get(room.slug);
      next.push({
        slug: room.slug,
        room,
        slot: i,
        flag,
        key,
        foot: prev?.foot ?? new THREE.Vector3(),
        poleH: prev?.poleH ?? poleHFor(0),
        H: flagH(),
        corner: prev?.corner ?? 0,
        short: prev?.short ?? false,
        roofY: prev?.roofY ?? 0,
        lift: 0,
        alpha: prev?.alpha ?? 0,
        alphaTo: prev?.alphaTo ?? 0,
        rect: prev?.rect ?? null,
        sim: prev?.sim ?? -1,
        depth: prev?.depth ?? 0,
        seed: seedOf(room.slug),
        bornAt: prev?.bornAt ?? (old.size ? now() + 2600 : 0), // new building: after its construction
      });
    });
    // release sim slots of removed flags
    for (let s = 0; s < simMax; s++) if (simOwner[s] && !next.some((f) => f.slug === simOwner[s]!.slug)) simOwner[s] = null;
    flags = next;
    bySlug.clear();
    for (const f of flags) bySlug.set(f.slug, f);
    for (let s = 0; s < simMax; s++) if (simOwner[s]) simOwner[s] = bySlug.get(simOwner[s]!.slug) ?? null;
    clothGeo.instanceCount = flags.length;
    poleGeo.instanceCount = flags.length;
    loadLogos();
    drawAtlas();
  }

  /* ---------------------------------------------------------------- atlas drawing (on change only) */
  let atlasKey = "";
  function drawAtlas() {
    if (!atlasCanvas) return;
    const key = flags.map((f) => `${f.slot}:${f.key}:${logos.get(f.flag.logo ?? "")?.img ? 1 : 0}`).join("|");
    if (key === atlasKey) return;
    atlasKey = key;
    const rows = atlasRows(flags.length);
    clothMat.uniforms.uRows.value = rows;
    const items: FaceItem[] = flags.map((f) => {
      const l = f.flag.logo ? logos.get(f.flag.logo) : undefined;
      return { slot: f.slot, flag: f.flag, logo: l?.img ?? null, logoLum: l?.lum ?? null };
    });
    drawFlagAtlas(atlasCanvas, items, rows);
    atlasTex.needsUpdate = true;
    rr();
  }
  function loadLogos() {
    if (typeof Image === "undefined") return;
    for (const f of flags) {
      const src = f.flag.logo;
      if (!src || logos.has(src)) continue;
      logos.set(src, { img: null, lum: null });
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        if (disposed) return;
        logos.set(src, { img, lum: logoLuminance(img) });
        drawAtlas();
      };
      img.src = src;
    }
  }

  /* ---------------------------------------------------------------- projection helpers */
  const v3 = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  let vpW = 1, vpH = 1;
  function project(x: number, y: number, z: number, r: Rect): boolean {
    const cam = map.camera();
    v3.set(x, y, z).applyMatrix4(cam.matrixWorldInverse);
    if (v3.z > -1) return false; // behind / at the camera
    v3.applyMatrix4(cam.projectionMatrix);
    const px = (v3.x * 0.5 + 0.5) * vpW, py = (-v3.y * 0.5 + 0.5) * vpH;
    if (px < r.x0) r.x0 = px;
    if (py < r.y0) r.y0 = py;
    if (px > r.x1) r.x1 = px;
    if (py > r.y1) r.y1 = py;
    return true;
  }
  /** distance along the view direction (fwd must be current) */
  function depthOf(x: number, y: number, z: number): number {
    const p = map.camera().position;
    return (x - p.x) * fwd.x + (y - p.y) * fwd.y + (z - p.z) * fwd.z;
  }
  /** metres per CSS px at the camera focus x 1000 (the blocks layer's LOD measure) */
  function focusDist(): number {
    const cam = map.camera() as THREE.PerspectiveCamera;
    cam.getWorldDirection(fwd);
    const fd = fwd.y < -0.02 ? Math.max(cell * 2, cam.position.y / -fwd.y) : 1e6;
    return ((fd * 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov || 34) / 2)) / Math.max(1, vpH)) * 1000;
  }
  const sstep = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  /* ---------------------------------------------------------------- obstacles (signs, labels, billboards) */
  /** C-2's label material (live LOD uniforms), found once in the scene */
  let labelU: Record<string, THREE.IUniform> | null = null;
  function labelUniforms(): Record<string, THREE.IUniform> | null {
    if (labelU) return labelU;
    let top: THREE.Object3D = layerRoot;
    while (top.parent) top = top.parent;
    const m = top.getObjectByName("holo-blocks:labels") as THREE.Mesh | undefined;
    const u = (m?.material as THREE.ShaderMaterial | undefined)?.uniforms;
    if (u?.uSignNear && u.uFocusDist) labelU = u;
    return labelU;
  }
  function obstacles(): Obstacle[] {
    const out: Obstacle[] = [];
    const cam = map.camera();
    const lu = labelUniforms();
    // our own measure (same formula as C-2's uFocusDist, but never stale before C-2's first frame)
    const fd = focusDist();
    const sNear = lu ? (lu.uSignNear.value as number) : SIGN_NEAR;
    const mFar = lu?.uMidFar ? (lu.uMidFar.value as number) : MID_FAR;
    // conservative: anything that may be partly visible in a LOD cross-fade counts as an obstacle
    const signOn = 1 - sstep(sNear * 0.9, sNear * 1.12, fd);
    const mid = sstep(sNear * 0.88, sNear * 1.05, fd) * (1 - sstep(mFar * 0.95, mFar * 1.12, fd));
    const far = sstep(mFar * 0.9, mFar * 1.08, fd);
    const px = lu?.uPx ? (lu.uPx.value as number) : vpW < 640 ? 150 : 180;
    // premium order (the blocks layer alternates far labels left / right by x then z)
    const gold = flags.map((f) => ({ f, i: blocks.info(f.slug) })).filter((o) => o.i?.gold).sort((a, b) => a.i!.base.x - b.i!.base.x || a.i!.base.z - b.i!.base.z);
    const goldIdx = new Map(gold.map((o, k) => [o.f.slug, k]));
    for (const f of flags) {
      const i = blocks.info(f.slug);
      if (!i) continue;
      const signW = Math.max(i.w, i.d) * 1.1; // C-2 draws 1.0x; a little margin
      const signH = signW * 0.25 + cell * 0.03;
      // only what the blocks declutter actually shows is an obstacle (a hidden label must not push flags away)
      const shown = blocks.labelShown?.(f.slug);
      const showSign = shown ? shown.sign : true;
      const showLabel = shown ? shown.label : true;
      if (signOn > 0.02 && showSign) {
        // the sign faces the camera (yaw only): its 4 corners
        const dx = cam.position.x - i.base.x, dz = cam.position.z - i.base.z;
        const l = Math.hypot(dx, dz) || 1;
        const rx = dz / l, rz = -dx / l;
        const r = emptyRect();
        const y0 = i.top.y + cell * 0.03, y1 = y0 + signW * 0.25;
        let ok = true;
        for (const s of [-0.5, 0.5]) for (const yy of [y0, y1]) ok = project(i.base.x + rx * s * signW, yy, i.base.z + rz * s * signW, r) && ok;
        if (ok) out.push({ kind: "sign", slug: f.slug, r: grow(r, 2), depth: depthOf(i.base.x, y0, i.base.z) });
      }
      // the storefront's FASCIA sign (front = south face, towards the home camera): a flag never covers it
      if (cam.position.z > i.base.z + i.d / 2 && (shown ? shown.fascia : true)) {
        const k = cell / 40;
        const sb = shopBand(i.w, k);
        const zf = i.base.z + i.d / 2 + 1.1 * k;
        const r = emptyRect();
        let ok = true;
        for (const s of [-0.5, 0.5]) for (const yy of [i.base.y + sb.G, i.base.y + sb.G + sb.F + 0.7 * k]) ok = project(i.base.x + s * sb.FW, yy, zf, r) && ok;
        if (ok) out.push({ kind: "sign", slug: f.slug, r: grow(r, 2), depth: depthOf(i.base.x, i.base.y + sb.G, zf) });
      }
      const prem = i.gold ? 1 : 0;
      if (Math.max(mid, far * prem) > 0.02 && showLabel) {
        const a = emptyRect();
        if (project(i.base.x, i.top.y + signH + cell * 0.08, i.base.z, a)) {
          const w = px * (far > 0.5 ? 0.92 : 1);
          const side = (goldIdx.get(f.slug) ?? 0) % 2 === 0 ? 1 : -1;
          const cx = a.x0 + side * (w * 0.5 - 6) * far * prem;
          const cy = a.y0 - (w / 16 + 4);
          out.push({ kind: "label", slug: f.slug, r: { x0: cx - w / 2 - 3, x1: cx + w / 2 + 3, y0: cy - w / 16 - 3, y1: cy + w / 16 + 3 } });
        }
      }
    }
    if (billboards) {
      for (const s of billboards.slots()) {
        const r = emptyRect();
        const rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
        let ok = true;
        for (const a of [-0.5, 0.5]) for (const b of [-0.5, 0.5]) ok = project(s.x + rx * a * s.w, s.y + b * s.h, s.z + rz * a * s.w, r) && ok;
        if (ok && r.x1 > 0 && r.y1 > 0 && r.x0 < vpW && r.y0 < vpH) out.push({ kind: "billboard", slug: "", r: grow(r, 2) });
      }
    }
    return out;
  }

  /* ---------------------------------------------------------------- wind (sideways + away from the camera) */
  const windTo = new THREE.Vector2(1, 0);
  function windTarget() {
    const cam = map.camera();
    cam.getWorldDirection(fwd);
    let fx = fwd.x, fz = fwd.z;
    const l = Math.hypot(fx, fz) || 1;
    fx /= l;
    fz /= l;
    // camera right on the ground
    const rx = -fz, rz = fx;
    // the side the clouds drift to (C-8 uCloudWind), else to the right
    const cw = cloudWind?.value;
    const side = cw && Math.abs(cw.x) + Math.abs(cw.y) > 0 ? (cw.x * rx + cw.y * rz >= 0 ? 1 : -1) : 1;
    // ~30 deg behind the sideways direction: the face stays readable, the cloth never swings towards the camera
    const wx = rx * side + fx * 0.55, wz = rz * side + fz * 0.55;
    const wl = Math.hypot(wx, wz) || 1;
    windTo.set(wx / wl, wz / wl);
  }

  /* ---------------------------------------------------------------- placement (each settle) */
  type Cand = { corner: number; short: boolean; foot: THREE.Vector3; poleH: number; rect: Rect | null; depth: number };
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const;

  let candDepth = 0;
  function candRect(foot: THREE.Vector3, poleH: number, H: number, wx: number, wz: number): Rect | null {
    const r = emptyRect();
    candDepth = Infinity;
    const L = H * 1.6;
    const top = foot.y + poleH;
    // pole + finial
    if (!project(foot.x, foot.y, foot.z, r)) return null;
    if (!project(foot.x, top + POLE_R * 4, foot.z, r)) return null;
    // cloth swept volume at its maximum swing (sideways +-0.3 H, sag to 1.35 H)
    const zx = -wz, zz = wx;
    for (const a of [0, 1])
      for (const b of [0, -1.35])
        for (const c of [-0.3, 0.3]) {
          const x = foot.x + wx * L * a + zx * c * H * a;
          const z = foot.z + wz * L * a + zz * c * H * a;
          if (!project(x, top + b * H, z, r)) return null;
          candDepth = Math.min(candDepth, depthOf(x, top + b * H, z));
        }
    candDepth = Math.min(candDepth, depthOf(foot.x, foot.y, foot.z));
    return grow(r, 2);
  }

  const dbg = { places: 0, inFramePlaces: 0, writes: 0, fades: 0, hoverTicks: 0, renders: 0, lastRenderAt: 0 };
  function place() {
    dbg.places++;
    if (!flags.length) return;
    const vp = opts.viewport();
    vpW = vp.width || 1;
    vpH = vp.height || 1;
    viewportH.value = vpH;
    windTarget();
    const cam = map.camera();
    cam.updateMatrixWorld();
    (cam as THREE.PerspectiveCamera).updateProjectionMatrix?.();
    cam.getWorldDirection(fwd);
    const fl = Math.hypot(fwd.x, fwd.z) || 1;
    const fx = fwd.x / fl, fz = fwd.z / fl;
    const obs = obstacles();
    const H = flagH();
    // order: premium first, then nearest to the camera (they get the best spots)
    const order = flags
      .map((f) => ({ f, i: blocks.info(f.slug) }))
      .filter((o) => o.i)
      .sort((a, b) => Number(b.i!.gold) - Number(a.i!.gold) || dist2(a.i!.base) - dist2(b.i!.base));
    function dist2(p: P3) {
      return (p.x - cam.position.x) ** 2 + (p.z - cam.position.z) ** 2;
    }
    for (const f of flags) if (!order.some((o) => o.f === f)) f.alphaTo = 0;
    let changed = false;
    for (const { f, i } of order) {
      const info = i!;
      // the building is being lifted on hover right now: measure without it
      const roofY = info.base.y + info.h;
      f.roofY = roofY;
      // candidates: corners by preference (back + downwind), then the same corners with a shorter / low pole (at the
      // home zoom a front corner keeps the bigger cloth under its own name label)
      const ranked = corners
        .map((c, k) => ({ k, s: (c[0] * fx + c[1] * fz) * 1 + (c[0] * windTo.x + c[1] * windTo.y) * 0.8 }))
        .sort((a, b) => b.s - a.s);
      const cands: Cand[] = [];
      for (const level of [0, 1, 2, 3])
        for (const { k } of ranked) {
          const short = level > 0;
          const c = corners[k];
          const inset = cell * 0.035;
          const foot = new THREE.Vector3(info.base.x + c[0] * (info.w / 2 - inset), roofY, info.base.z + c[1] * (info.d / 2 - inset));
          const poleH = poleHFor(level);
          const rect = candRect(foot, poleH, H, windTo.x, windTo.y);
          cands.push({ corner: k, short, foot, poleH, rect, depth: candDepth });
        }
      const offscreen = cands.every((c) => !c.rect || c.rect.x1 < 0 || c.rect.y1 < 0 || c.rect.x0 > vpW || c.rect.y0 > vpH);
      // too small to read (far overview): a 2 px speck is noise, not a flag
      const tiny = cands[0].rect ? cands[0].rect.y1 - cands[0].rect.y0 < 7 : true;
      let d = offscreen || tiny ? { candidate: 0, alpha: offscreen ? 1 : 0, overlap: 0, kinds: [] } : decide(cands.map((c) => (c.rect ? { r: c.rect, depth: c.depth } : null)), obs);
      if (f.bornAt > now()) d = { ...d, alpha: 0 };
      const c = cands[d.candidate];
      if (f.corner !== c.corner || f.short !== c.short || f.alphaTo !== d.alpha || f.foot.distanceToSquared(c.foot) > 1e-4 || f.poleH !== c.poleH) changed = true;
      f.corner = c.corner;
      f.short = c.short;
      f.foot.copy(c.foot);
      f.poleH = c.poleH;
      f.H = H;
      f.rect = c.rect;
      f.alphaTo = d.alpha;
      f.depth = c.depth;
      if (d.alpha > 0 && c.rect && !offscreen) obs.push({ kind: "flag", slug: f.slug, r: c.rect });
    }
    if (assignSims()) changed = true;
    if (!animTicking && (wind.value.x !== windTo.x || wind.value.y !== windTo.y)) {
      // static tiers: no frames to ease the wind, so it takes the new direction at once (it is what we tested)
      wind.value.x = windTo.x;
      wind.value.y = windTo.y;
      changed = true;
    }
    // render on demand: ask for a frame only when the placement actually changed (no settle -> render -> settle loop)
    if (changed || !placedOnce) writeAll();
    placedOnce = true;
    // remember the pose this placement was made for
    const pm = map.camera().matrixWorld.elements;
    for (let k = 0; k < 16; k++) placedPose[k] = pm[k];
    placedPose[16] = vpW;
    poseDirty = false;
    lastPlaceT = now();
    startFade();
  }
  let placedOnce = false;

  /* ---------------------------------------------------------------- sim slots: the nearest visible, big-enough flags */
  function assignSims(): boolean {
    let changed = false;
    const n = reduced || !animTicking ? 0 : Math.min(simMax, SIM_MAX[tier]);
    const cand = flags
      .filter((f) => f.alphaTo >= 0.99 && f.rect && f.rect.y1 - f.rect.y0 > 36 && f.rect.x1 > 0 && f.rect.x0 < vpW && f.rect.y1 > 0 && f.rect.y0 < vpH)
      .sort((a, b) => b.rect!.y1 - b.rect!.y0 - (a.rect!.y1 - a.rect!.y0))
      .slice(0, n);
    const keep = new Set(cand.map((f) => f.slug));
    for (let s = 0; s < simMax; s++) {
      const o = simOwner[s];
      if (o && !keep.has(o.slug)) {
        o.sim = -1;
        simOwner[s] = null;
        changed = true;
      }
    }
    for (const f of cand) {
      if (f.sim >= 0 && simOwner[f.sim] === f) continue;
      const s = simOwner.findIndex((o) => !o);
      if (s < 0) break;
      simOwner[s] = f;
      f.sim = s;
      changed = true;
      const L = f.H * 1.6;
      let c = cloths[s];
      if (!c) c = cloths[s] = new Cloth(L, f.H, f.seed);
      else if (Math.abs(c.L - L) > 1e-3 || Math.abs(c.H - f.H) > 1e-3) c.resize(L, f.H);
      c.seed = f.seed;
      c.setWind(wind.value.x, wind.value.y, 1);
      c.reset();
      c.advance(0.5); // settle out of the straight start
    }
    for (const f of flags) if (f.sim >= 0 && simOwner[f.sim] !== f) f.sim = -1;
    return changed;
  }

  /* ---------------------------------------------------------------- instance attributes */
  function writeOne(f: F) {
    const i = f.slot;
    const lift = f.lift;
    const P = aPole.array as Float32Array, Fl = aFlag.array as Float32Array, B = aBase.array as Float32Array, V = aPoleV.array as Float32Array;
    const o = i * 4;
    P[o] = f.foot.x;
    P[o + 1] = f.foot.y + lift + f.poleH - POLE_R * 2;
    P[o + 2] = f.foot.z;
    P[o + 3] = f.sim;
    Fl[o] = f.slot;
    Fl[o + 1] = f.H;
    Fl[o + 2] = f.alpha;
    Fl[o + 3] = f.seed;
    B[o] = f.foot.x;
    B[o + 1] = f.foot.y + lift;
    B[o + 2] = f.foot.z;
    B[o + 3] = f.poleH;
    V[o] = f.alpha;
    V[o + 1] = POLE_R;
  }
  function writeAll() {
    dbg.writes++;
    for (const f of flags) writeOne(f);
    aPole.needsUpdate = aFlag.needsUpdate = aBase.needsUpdate = aPoleV.needsUpdate = true;
    rr();
  }

  /* ---------------------------------------------------------------- fades (eased, frames only while they run) */
  let fading = false;
  function startFade() {
    if (fading) return;
    if (!flags.some((f) => Math.abs(f.alpha - f.alphaTo) > 0.001)) return;
    if (!animTicking) {
      // static tiers (0-1, reduced motion): snap, one frame, no animation loop (render on demand stays at 0 fps idle)
      for (const f of flags) {
        f.alpha = f.alphaTo;
        writeOne(f);
      }
      aFlag.needsUpdate = aPoleV.needsUpdate = true;
      rr();
      return;
    }
    // tiers 2+: the map's ambient loop (30 fps) already runs every frame callback, so the fade rides on it and
    // never asks for full-rate frames of its own
    fading = true;
    dbg.fades++;
    rr();
  }

  /* ---------------------------------------------------------------- per frame */
  let animTicking = tier >= 2 && !reduced;
  let roomHidden = false;
  const offFrame = map.onFrame((dt) => {
    if (disposed) return;
    // room view: hide every flag (eased)
    const inRoom = !!blocks.focused;
    const visTo = inRoom ? 0 : 1;
    if (Math.abs(vis.value - visTo) > 0.001) {
      vis.value += (visTo - vis.value) * (1 - Math.exp(-10 * dt));
      if (Math.abs(vis.value - visTo) < 0.01) vis.value = visTo;
      rr();
    }
    if (inRoom !== roomHidden) {
      roomHidden = inRoom;
      if (!inRoom) poseDirty = true;
    }
    watchPose(true);
    // wind direction eases towards the camera-relative target (a gentle wind shift, never a snap)
    const k = 1 - Math.exp(-3 * dt);
    const wx = wind.value.x + (windTo.x - wind.value.x) * k, wz = wind.value.y + (windTo.y - wind.value.y) * k;
    const wl = Math.hypot(wx, wz) || 1;
    wind.value.x = wx / wl;
    wind.value.y = wz / wl;
    // fades
    if (fading) {
      let any = false;
      const kf = 1 - Math.exp(-9 * dt);
      for (const f of flags) {
        if (Math.abs(f.alpha - f.alphaTo) > 0.001) {
          f.alpha += (f.alphaTo - f.alpha) * kf;
          if (Math.abs(f.alpha - f.alphaTo) < 0.01) f.alpha = f.alphaTo;
          else any = true;
          writeOne(f);
        }
      }
      aFlag.needsUpdate = aPoleV.needsUpdate = true;
      if (!any) fading = false;
    }
    if (!animTicking || vis.value < 0.01) return;
    flagTime.value += Math.min(dt, 0.1);
    // cloth: fixed 30 Hz steps, interpolated into the sim texture
    let simOn = false;
    for (let s = 0; s < simMax; s++) {
      const f = simOwner[s];
      const c = cloths[s];
      if (!f || !c || f.alpha < 0.01) continue;
      simOn = true;
      c.setWind(wind.value.x, wind.value.y, 1);
      const a = c.advance(dt);
      c.sample(a, simPos, simNrm, 0);
      simData.set(simPos, s * 2 * NP * 4);
      simData.set(simNrm, (s * 2 + 1) * NP * 4);
    }
    if (simOn) simTex.needsUpdate = true;
  });

  /* ---------------------------------------------------------------- camera stops -> placement
   * Placement runs once the camera pose has really stopped changing (~220 ms without movement) and differs from the
   * pose of the last placement. Driven by the frames the camera itself causes (+ settled events), so it never asks
   * for frames of its own while idle, and a camera restored after a room view (no settled event) is caught too. */
  const placedPose = new Float32Array(17).fill(NaN);
  const framePose = new Float32Array(16);
  let lastMove = 0;
  let poseDirty = true;
  let poseTimer: ReturnType<typeof setTimeout> | null = null;
  /** pose difference that matters on screen: rotation terms > 3e-4, position > 3e-4 x camera height (sub-pixel
   *  easing tails of a stopping camera count as "still", so the final placement lands in the camera's last frame) */
  function poseDiff(ref: Float32Array, m: ArrayLike<number>): boolean {
    const tol = Math.max(50, Math.abs(m[13])) * 3e-4;
    for (let i = 0; i < 16; i++) if (!(Math.abs(ref[i] - m[i]) <= (i >= 12 && i <= 14 ? tol : 3e-4))) return true;
    return false;
  }
  function poseMoved(ref: Float32Array): boolean {
    const m = map.camera().matrixWorld.elements;
    const moved = poseDiff(ref, m);
    for (let i = 0; i < 16; i++) ref[i] = m[i];
    return moved;
  }
  let lastPlaceT = 0;
  function differsFromPlaced(): boolean {
    return poseDiff(placedPose, map.camera().matrixWorld.elements) || placedPose[16] !== opts.viewport().width;
  }
  /** settled event / frame: note movement; a frame with a still camera places right away, INSIDE that frame (no
   *  extra render); the timer is the fallback for a camera that stopped on its very last frame */
  function watchPose(frame = false) {
    if (poseMoved(framePose)) lastMove = now();
    else if (frame && !blocks.focused && (poseDirty || (now() - lastPlaceT > 150 && differsFromPlaced()) || (reveal.value < 0.999 && now() - lastPlaceT > 300))) {
      // the entry reveal grows the buildings while the camera stands still: follow it every ~300 ms
      inFrame = true;
      dbg.inFramePlaces++;
      try {
        place();
      } finally {
        inFrame = false;
      }
    }
    if (!poseTimer) poseTimer = setTimeout(checkPose, 160);
  }
  function checkPose() {
    poseTimer = null;
    if (disposed) return;
    if (now() - lastMove < 140) {
      poseTimer = setTimeout(checkPose, 80);
      return;
    }
    if (blocks.focused) return; // hidden anyway; re-placed when the room view closes
    if (!poseDirty && !differsFromPlaced()) return;
    place();
  }
  const offCam = map.onCamera((s) => {
    if (!disposed && s.settled) watchPose();
  });

  /* ---------------------------------------------------------------- hover: keep the pole on the lifted roof */
  let hoverTimer: ReturnType<typeof setInterval> | null = null;
  function trackHover() {
    if (hoverTimer) return;
    let n = 0;
    hoverTimer = setInterval(() => {
      dbg.hoverTicks++;
      let moving = false;
      for (const f of flags) {
        const i = blocks.info(f.slug);
        if (!i) continue;
        // hover lift = the block's top minus its resting top (body + setback crown)
        const lift = i.top.y - (i.base.y + i.h + (buildingStyle(f.slug, i.gold, cell).crown ? CROWN_H * cell : 0));
        if (Math.abs(lift - f.lift) > 0.01) {
          f.lift = lift;
          writeOne(f);
          moving = true;
        }
      }
      if (moving) {
        aPole.needsUpdate = aBase.needsUpdate = true;
        rr();
      }
      if (++n > 40 && !moving) {
        clearInterval(hoverTimer!);
        hoverTimer = null;
      }
    }, 33);
  }

  build(opts.rooms);
  windTarget();
  wind.value.set(windTo.x, windTo.y, 1, 0);
  // first placement once the camera has a pose
  // first placement; the entry reveal is then followed inside its own frames (watchPose)
  const firstT = setTimeout(() => !disposed && place(), 120);


  const handle: FlagsHandle = {
    update(rooms) {
      build(rooms);
      // vote growth animates the building for ~1.3 s: place again once it stands
      place();
      setTimeout(() => !disposed && place(), 1500);
      setTimeout(() => !disposed && place(), 2900);
    },
    hover() {
      trackHover();
    },
    setTier(t) {
      tier = t;
      gain.value = t >= 2 ? 0.84 : 1;
      clothMat.uniforms.uFlat.value = t <= 1 ? 1 : 0;
      animTicking = t >= 2 && !reduced;
      place();
    },
    setBillboards(bb) {
      billboards = bb;
      place();
    },
    relayout: () => place(),
    async pose(p) {
      await map.camera3?.setState?.({ x: p.x, z: p.z, dist: p.dist, heading: p.heading ?? 0 }, { ms: 0 });
    },
    async look(slug, distance = 260) {
      const f = bySlug.get(slug);
      const i = blocks.info(slug);
      if (!f || !i || !map.camera3) return;
      // close: centre the flag itself (pole top + half the cloth downwind), else the building
      const L = f.H * 1.6;
      // the ground point behind the flag on the view ray (flyTo aims at the ground), so the flag sits mid-screen
      const cam = map.camera();
      cam.getWorldDirection(fwd);
      const fl = Math.hypot(fwd.x, fwd.z) || 1;
      const fy = f.foot.y + f.poleH - f.H * 0.6;
      const k = fy * Math.tan(THREE.MathUtils.degToRad(54));
      const t = distance < 220
        ? { x: f.foot.x + windTo.x * L * 0.5 + (fwd.x / fl) * k, y: 0, z: f.foot.z + windTo.y * L * 0.5 + (fwd.z / fl) * k }
        : { x: i.base.x, y: i.base.y + i.h, z: i.base.z };
      await map.camera3.flyTo(t, { distance, ms: 900 });
    },
    audit() {
      const vp = opts.viewport();
      vpW = vp.width || 1;
      vpH = vp.height || 1;
      const cam = map.camera();
      cam.updateMatrixWorld();
      cam.getWorldDirection(fwd);
      const obs = obstacles();
      const out: FlagAudit["flags"] = flags.map((f) => {
        // the rect as drawn now (current wind, current pose)
        const foot = new THREE.Vector3(f.foot.x, f.foot.y + f.lift, f.foot.z);
        const r = candRect(foot, f.poleH, f.H, wind.value.x, wind.value.y);
        return { slug: f.slug, alpha: f.alpha * vis.value, rect: r, depth: candDepth, corner: f.corner, short: f.short, sim: f.sim >= 0 };
      });
      const overlaps: FlagAudit["overlaps"] = [];
      const onScreen = (r: Rect) => r.x1 > 0 && r.y1 > 0 && r.x0 < vpW && r.y0 < vpH;
      const visible = out.filter((f) => f.alpha >= 0.5 && f.rect && onScreen(f.rect));
      for (const f of visible) {
        const r = grow(f.rect!, -2);
        const skip = behindSign(f);
        for (const o of obs) {
          if (skip(o)) continue;
          const a = overlapArea(r, o.r);
          if (a > 0) overlaps.push({ slug: f.slug, with: o.slug, kind: o.kind, px: Math.round(a) });
        }
        for (const g of visible) {
          if (g === f || g.slug < f.slug) continue;
          const a = overlapArea(r, grow(g.rect!, -2));
          if (a > 0) overlaps.push({ slug: f.slug, with: g.slug, kind: "flag", px: Math.round(a) });
        }
      }
      return { camera: { x: cam.position.x, y: cam.position.y, z: cam.position.z }, flags: out, obstacles: obs, overlaps };
    },
    stats() {
      return {
        flags: flags.length,
        visible: flags.filter((f) => f.alpha >= 0.99).length,
        faded: flags.filter((f) => f.alpha > 0.01 && f.alpha < 0.99).length,
        sim: simOwner.filter(Boolean).length,
        drawCalls: flags.length ? 2 : 0,
        /** GPU estimate of the flags' own textures: face atlas (+ mips) and the cloth float texture, MB */
        texMB: Math.round((((atlasCanvas?.width ?? 0) * (atlasCanvas?.height ?? 0) * 4 * 4) / 3 + simData.byteLength) / 104857.6) / 10,
        ...dbg,
        fading,
      };
    },
    dispose() {
      disposed = true;
      clearTimeout(firstT);

      if (poseTimer) clearTimeout(poseTimer);
      if (hoverTimer) clearInterval(hoverTimer);
      offFrame();
      offCam();
      root.remove(poleMesh, clothMesh);
      layerRoot.remove(root);
      clothGeo.dispose();
      poleGeo.dispose();
      clothMat.dispose();
      poleMat.dispose();
      atlasTex.dispose();
      simTex.dispose();
    },
  };
  if (typeof window !== "undefined") (window as unknown as { __vtFlags?: FlagsHandle }).__vtFlags = handle;
  return handle;
}

export { resolveFlag } from "./palette";

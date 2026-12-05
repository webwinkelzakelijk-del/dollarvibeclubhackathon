/**
 * H-3 — BRANDS ON THE MAP.
 *
 *   const blocks = mountBlocks(layerRoot, { rooms, tier, camera, requestRender, setAnimating, onFrame, camera3 })
 *
 * Draw calls: 1 InstancedMesh for every block (rooms + Tribe Center hub + mainframe pillar),
 * 1 InstancedMesh for every light pool, 1 merged mesh for the hub rings + beam, and 1 hologram panel
 * only while a room view is open. Zero per-frame allocations; everything animated runs on wall-clock
 * time (performance.now) so slow machines stay in sync; ambient motion is a single uTime uniform.
 */
import * as THREE from "three";
import type { LiveRoom } from "@/lib/rooms";
import type { BlockInfo, BlocksHandle, BlocksOptions, P3, Tier } from "./types";
import { BLOCK_FRAG, BLOCK_VERT, PANEL_FRAG, PANEL_VERT, POOL_FRAG, POOL_VERT, RING_FRAG, RING_VERT } from "./shaders";
import {
  BASE_H,
  CELL,
  FOOT,
  HUB_FOOT,
  HUB_H,
  blockHeight,
  clamp01,
  defaultCellToWorld,
  expoOut,
  floorBand,
  floorsFor,
  seedOf,
} from "./layout";

export type * from "./types";
export { floorsFor, blockHeight, CELL } from "./layout";

export const HUB_ID = "__hub";
const SLOT_HUB = 0;
const SLOT_PILLAR = 1;
const FIRST = 2;

/** Default sponsored (gold) slugs — same demo sponsors the terrace city uses until Lane G data loads. */
const DEFAULT_SPONSORED = ["breezedeploy", "tommyyipxyz"];

export const BUILD_MS = 2600;
export const GROW_MS = 1300;
const LIFT = 0.12; // hover lift, fraction of a cell

const COLORS = {
  blue: new THREE.Color("#2F8BFF"),
  blueHi: new THREE.Color("#5FB6FF"),
  ice: new THREE.Color("#DCE6FF"),
  gold: new THREE.Color("#C98A2E"),
  goldHi: new THREE.Color("#F2C06B"),
};

type Block = {
  slug: string;
  room: LiveRoom;
  idx: number;
  base: P3;
  floors: number;
  h: number;
  hFrom: number;
  hTo: number;
  growT0: number;
  build: number;
  buildT0: number; // <0 = not building
  hover: number;
  hoverTo: number;
  flash: number;
  dim: number;
  dimTo: number;
  gold: number;
  seed: number;
};

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

export function mountBlocks(layerRoot: THREE.Object3D, opts: BlocksOptions): BlocksHandle {
  const cell = opts.cellSize ?? CELL;
  const cellToWorld = opts.cellToWorld ?? defaultCellToWorld(cell);
  const groundY = opts.groundY ?? (() => 0);
  let tier: Tier = opts.tier ?? 3;
  let sponsored = new Set(opts.sponsored ?? DEFAULT_SPONSORED);
  const time = opts.timeUniform ?? { value: 0 };
  const ownsTime = !opts.timeUniform;
  const requestRender = () => opts.requestRender?.();

  const root = new THREE.Group();
  root.name = "holo-blocks";
  layerRoot.add(root);

  /* ------------------------------------------------------------------ materials */
  const blockMat = new THREE.ShaderMaterial({
    vertexShader: BLOCK_VERT,
    fragmentShader: BLOCK_FRAG,
    transparent: true,
    depthWrite: true,
    side: THREE.FrontSide,
    uniforms: {
      uTime: time,
      uLift: { value: LIFT * cell },
      uFocus: { value: -1 },
      uDetail: { value: tier >= 2 ? 1 : 0 },
      uBlue: { value: COLORS.blue },
      uBlueHi: { value: COLORS.blueHi },
      uGold: { value: COLORS.gold },
      uGoldHi: { value: COLORS.goldHi },
      uIce: { value: COLORS.ice },
    },
  });
  const poolMat = new THREE.ShaderMaterial({
    vertexShader: POOL_VERT,
    fragmentShader: POOL_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: time, uBlue: { value: COLORS.blue }, uGold: { value: COLORS.goldHi } },
  });

  /* ------------------------------------------------------------------ instanced meshes */
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  boxGeo.translate(0, 0.5, 0); // y spans 0..1 so scale.y = height
  const poolGeo = new THREE.PlaneGeometry(1, 1);
  poolGeo.rotateX(-Math.PI / 2);

  let cap = 0;
  let blockMesh: THREE.InstancedMesh;
  let poolMesh: THREE.InstancedMesh;
  let aState: THREE.InstancedBufferAttribute;
  let aMeta: THREE.InstancedBufferAttribute;
  let aPool: THREE.InstancedBufferAttribute;

  function alloc(n: number) {
    const old = cap ? { m: blockMesh.instanceMatrix.array, s: aState.array, me: aMeta.array, pm: poolMesh.instanceMatrix.array, p: aPool.array } : null;
    if (cap) {
      root.remove(blockMesh, poolMesh);
      blockMesh.dispose();
      poolMesh.dispose();
    }
    cap = n;
    blockMesh = new THREE.InstancedMesh(boxGeo, blockMat, cap);
    blockMesh.name = "holo-blocks:blocks";
    blockMesh.frustumCulled = false;
    blockMesh.renderOrder = 2;
    poolMesh = new THREE.InstancedMesh(poolGeo, poolMat, cap);
    poolMesh.name = "holo-blocks:pools";
    poolMesh.frustumCulled = false;
    poolMesh.renderOrder = 1;
    aState = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    aMeta = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    aPool = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    aState.setUsage(THREE.DynamicDrawUsage);
    aMeta.setUsage(THREE.DynamicDrawUsage);
    aPool.setUsage(THREE.DynamicDrawUsage);
    blockMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // the attributes live on per-mesh geometry clones so reallocating never touches a mesh in flight
    blockMesh.geometry = boxGeo.clone();
    blockMesh.geometry.setAttribute("aState", aState);
    blockMesh.geometry.setAttribute("aMeta", aMeta);
    poolMesh.geometry = poolGeo.clone();
    poolMesh.geometry.setAttribute("aPool", aPool);
    if (old) {
      (blockMesh.instanceMatrix.array as Float32Array).set(old.m);
      (aState.array as Float32Array).set(old.s);
      (aMeta.array as Float32Array).set(old.me);
      (poolMesh.instanceMatrix.array as Float32Array).set(old.pm);
      (aPool.array as Float32Array).set(old.p);
    }
    root.add(poolMesh, blockMesh);
  }

  /* ------------------------------------------------------------------ hub rings + beam (one mesh) */
  const hubBase = (() => {
    const a = cellToWorld(0, 0);
    const b = cellToWorld(1, 1);
    const x = (a.x + b.x) / 2;
    const z = (a.z + b.z) / 2;
    return { x, y: groundY(x, z), z };
  })();
  const hubH = HUB_H * cell;
  const beamH = cell * 6;
  const ringMesh = (() => {
    const parts: THREE.BufferGeometry[] = [];
    const radii = [0.95, 1.25, 1.6];
    radii.forEach((r, i) => {
      const g = new THREE.RingGeometry(r * cell - 0.05 * cell, r * cell, 96, 1);
      g.rotateX(-Math.PI / 2);
      g.translate(0, (0.15 + i * 0.42) * cell, 0);
      // uv.x = angle 0..1, uv.y = radial 0..1 (RingGeometry gives planar uvs; rebuild)
      const pos = g.attributes.position;
      const uv = g.attributes.uv;
      for (let k = 0; k < pos.count; k++) {
        const px = pos.getX(k);
        const pz = pos.getZ(k);
        const ang = (Math.atan2(pz, px) / (Math.PI * 2) + 1) % 1;
        const rr = Math.hypot(px, pz);
        uv.setXY(k, ang, (rr - (r - 0.05) * cell) / (0.05 * cell));
      }
      g.setAttribute("aRing", new THREE.Float32BufferAttribute(new Array(pos.count).fill(0).flatMap(() => [0, i]), 2));
      parts.push(g);
    });
    const beam = new THREE.CylinderGeometry(0.32 * cell, 0.5 * cell, beamH, 32, 1, true);
    beam.translate(0, beamH / 2, 0);
    beam.setAttribute("aRing", new THREE.Float32BufferAttribute(new Array(beam.attributes.position.count).fill(0).flatMap(() => [1, 0]), 2));
    parts.push(beam);
    const merged = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    const m = new THREE.Mesh(
      merged,
      new THREE.ShaderMaterial({
        vertexShader: RING_VERT,
        fragmentShader: RING_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: time, uBlueHi: { value: COLORS.blueHi }, uIce: { value: COLORS.ice }, uBeamH: { value: beamH }, uGlow: { value: 1 } },
      }),
    );
    m.name = "holo-blocks:hub-rings";
    m.position.set(hubBase.x, hubBase.y, hubBase.z);
    m.renderOrder = 3;
    m.frustumCulled = false;
    root.add(m);
    return m;
  })();

  /* ------------------------------------------------------------------ block bookkeeping */
  const blocks: Block[] = [];
  const bySlug = new Map<string, Block>();
  let count = FIRST; // instance count incl. hub + pillar slots
  const pillar = { on: 0, to: 0, x: 0, y: 0, z: 0, h: 0, w: 0 };
  let hubHover = 0;
  let hubHoverTo = 0;

  alloc(Math.max(16, opts.rooms.length + FIRST + 16));

  function writeMatrix(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number) {
    const e = mesh.instanceMatrix.array as Float32Array;
    const o = i * 16;
    e[o] = sx; e[o + 1] = 0; e[o + 2] = 0; e[o + 3] = 0;
    e[o + 4] = 0; e[o + 5] = sy; e[o + 6] = 0; e[o + 7] = 0;
    e[o + 8] = 0; e[o + 9] = 0; e[o + 10] = sz; e[o + 11] = 0;
    e[o + 12] = x; e[o + 13] = y; e[o + 14] = z; e[o + 15] = 1;
  }

  function writeBlock(b: Block) {
    const w = FOOT * cell;
    writeMatrix(blockMesh, b.idx, b.base.x, b.base.y, b.base.z, w, Math.max(0.001, b.h), w);
    const s = aState.array as Float32Array;
    const m = aMeta.array as Float32Array;
    const p = aPool.array as Float32Array;
    const o = b.idx * 4;
    s[o] = b.hover; s[o + 1] = b.build; s[o + 2] = b.gold; s[o + 3] = b.dim;
    m[o] = floorBand(cell); m[o + 1] = 0; m[o + 2] = b.flash; m[o + 3] = b.seed;
    // pool: brighter for taller blocks; while building it swells in with the scan line
    const tall = Math.min(1, 0.55 + 0.06 * (b.floors - 1));
    const r = FOOT * cell * (2.5 + 0.12 * Math.min(8, b.floors - 1));
    writeMatrix(poolMesh, b.idx, b.base.x, b.base.y + 0.03 * cell, b.base.z, r, 1, r);
    p[o] = tall * (0.25 + 0.75 * b.build) + b.flash * 0.4; p[o + 1] = b.gold; p[o + 2] = b.hover; p[o + 3] = b.dim;
  }

  function writeHub() {
    const w = HUB_FOOT * cell;
    writeMatrix(blockMesh, SLOT_HUB, hubBase.x, hubBase.y, hubBase.z, w, hubH, w);
    const s = aState.array as Float32Array;
    const m = aMeta.array as Float32Array;
    const p = aPool.array as Float32Array;
    s[0] = hubHover; s[1] = 1; s[2] = 0; s[3] = 0;
    m[0] = hubH / 4; m[1] = 1; m[2] = 0; m[3] = 0.37;
    const r = HUB_FOOT * cell * 3.4;
    writeMatrix(poolMesh, SLOT_HUB, hubBase.x, hubBase.y + 0.03 * cell, hubBase.z, r, 1, r);
    p[0] = 1.25; p[1] = 0; p[2] = hubHover; p[3] = 0;
  }

  function writePillar() {
    const o = SLOT_PILLAR * 4;
    const s = aState.array as Float32Array;
    const m = aMeta.array as Float32Array;
    const p = aPool.array as Float32Array;
    const vis = pillar.on;
    writeMatrix(blockMesh, SLOT_PILLAR, pillar.x, pillar.y, pillar.z, pillar.w * vis + 1e-4, Math.max(1e-4, pillar.h * vis), pillar.w * vis + 1e-4);
    s[o] = 0; s[o + 1] = vis; s[o + 2] = 0; s[o + 3] = 0;
    m[o] = pillar.h / 3 || 1; m[o + 1] = 2; m[o + 2] = 0; m[o + 3] = 0.71;
    writeMatrix(poolMesh, SLOT_PILLAR, pillar.x, pillar.y + 0.035 * cell, pillar.z, pillar.w * 6 * vis + 1e-4, 1, pillar.w * 6 * vis + 1e-4);
    p[o] = 0.9 * vis; p[o + 1] = 0; p[o + 2] = 0; p[o + 3] = 0;
  }

  function flush() {
    blockMesh.count = count;
    poolMesh.count = count;
    blockMesh.instanceMatrix.needsUpdate = true;
    poolMesh.instanceMatrix.needsUpdate = true;
    aState.needsUpdate = true;
    aMeta.needsUpdate = true;
    aPool.needsUpdate = true;
  }

  function makeBlock(room: LiveRoom, idx: number): Block {
    const c = cellToWorld(room.x, room.y);
    const base = { x: c.x, y: groundY(c.x, c.z), z: c.z };
    const floors = floorsFor(room.netVotes);
    const h = blockHeight(floors, cell);
    return {
      slug: room.slug, room, idx, base, floors, h, hFrom: h, hTo: h, growT0: -1,
      build: 1, buildT0: -1, hover: 0, hoverTo: 0, flash: 0, dim: 0, dimTo: highlightSet && !highlightSet.has(room.slug) ? 1 : 0,
      gold: sponsored.has(room.slug) ? 1 : 0, seed: seedOf(room.slug),
    };
  }

  let highlightSet: Set<string> | null = null;

  function update(rooms: LiveRoom[]) {
    const seen = new Set<string>();
    for (const room of rooms) {
      seen.add(room.slug);
      const b = bySlug.get(room.slug);
      if (b) {
        b.room = room;
        if (room.x !== b.room.x || room.y !== b.room.y) {
          const c = cellToWorld(room.x, room.y);
          b.base = { x: c.x, y: groundY(c.x, c.z), z: c.z };
        }
        const f = floorsFor(room.netVotes);
        if (f !== b.floors) grow(room.slug, f);
        continue;
      }
      if (count >= cap) alloc(cap * 2);
      const nb = makeBlock(room, count++);
      blocks.push(nb);
      bySlug.set(nb.slug, nb);
    }
    // removed rooms: swap-remove so instances stay packed
    for (let i = blocks.length - 1; i >= 0; i--) {
      const b = blocks[i];
      if (seen.has(b.slug)) continue;
      const last = blocks[blocks.length - 1];
      bySlug.delete(b.slug);
      if (last !== b) {
        last.idx = b.idx;
        blocks[i] = last;
      }
      blocks.pop();
      count--;
    }
    if (focusedSlug && !bySlug.has(focusedSlug)) void focus(null);
    for (const b of blocks) writeBlock(b);
    writeHub();
    writePillar();
    flush();
    syncFocusUniform();
    requestRender();
  }

  /* ------------------------------------------------------------------ animation loop */
  let animating = false;
  let hoverSlug: string | null = null;

  function setAnim(on: boolean) {
    if (on === animating) return;
    animating = on;
    opts.setAnimating?.(on);
    if (on && !opts.onFrame) startOwnLoop();
  }
  function kick() {
    setAnim(true);
    requestRender();
  }

  function step(dt: number) {
    if (ownsTime && !opts.onFrame) time.value += dt;
    const t = now();
    const kEase = 1 - Math.exp(-14 * dt);
    const kDim = 1 - Math.exp(-6 * dt);
    let busy = false;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      let dirty = false;
      if (b.buildT0 >= 0) {
        const u = clamp01((t - b.buildT0) / BUILD_MS);
        // power2.inOut: slow start, steady climb, settle
        b.build = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        if (u >= 1) {
          b.buildT0 = -1;
          b.build = 1;
          b.flash = 1;
        }
        dirty = true;
      }
      if (b.growT0 >= 0) {
        const u = clamp01((t - b.growT0) / GROW_MS);
        b.h = b.hFrom + (b.hTo - b.hFrom) * expoOut(u);
        if (u >= 1) {
          b.growT0 = -1;
          b.h = b.hTo;
        }
        dirty = true;
      }
      if (b.flash > 0.001) {
        b.flash *= Math.exp(-2.2 * dt);
        if (b.flash < 0.01) b.flash = 0;
        dirty = true;
      }
      if (Math.abs(b.hover - b.hoverTo) > 0.002) {
        b.hover += (b.hoverTo - b.hover) * kEase;
        dirty = true;
      } else if (b.hover !== b.hoverTo) {
        b.hover = b.hoverTo;
        dirty = true;
      }
      if (Math.abs(b.dim - b.dimTo) > 0.002) {
        b.dim += (b.dimTo - b.dim) * kDim;
        dirty = true;
      } else if (b.dim !== b.dimTo) {
        b.dim = b.dimTo;
        dirty = true;
      }
      if (dirty) {
        writeBlock(b);
        busy = true;
      }
    }
    if (Math.abs(hubHover - hubHoverTo) > 0.002) {
      hubHover += (hubHoverTo - hubHover) * kEase;
      writeHub();
      busy = true;
    } else if (hubHover !== hubHoverTo) {
      hubHover = hubHoverTo;
      writeHub();
      busy = true;
    }
    if (Math.abs(pillar.on - pillar.to) > 0.002) {
      pillar.on += (pillar.to - pillar.on) * (1 - Math.exp(-7 * dt));
      writePillar();
      busy = true;
    } else if (pillar.on !== pillar.to) {
      pillar.on = pillar.to;
      writePillar();
      busy = true;
    }
    if (panel) busy = stepPanel(t) || busy;
    if (busy) flush();
    else setAnim(false);
  }

  let unsubFrame: (() => void) | null = null;
  if (opts.onFrame) unsubFrame = opts.onFrame((dt) => step(dt));

  // fallback loop when the host gives us no frame hook (stops itself when idle)
  let raf = 0;
  let lastT = 0;
  function startOwnLoop() {
    if (raf || typeof requestAnimationFrame === "undefined") return;
    lastT = now();
    const tick = () => {
      const t = now();
      const dt = Math.min(0.05, (t - lastT) / 1000);
      lastT = t;
      step(dt);
      requestRender();
      raf = animating ? requestAnimationFrame(tick) : 0;
    };
    raf = requestAnimationFrame(tick);
  }

  /* ------------------------------------------------------------------ picking */
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const box = new THREE.Box3();
  const hit = new THREE.Vector3();
  const v3 = new THREE.Vector3();

  function raycast(ray: THREE.Ray): { slug: string; distance: number } | null {
    let best: string | null = null;
    let bestD = Infinity;
    const half = (FOOT * cell) / 2;
    const lift = LIFT * cell;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.build < 0.05) continue;
      const y0 = b.base.y + b.hover * lift;
      box.min.set(b.base.x - half, y0, b.base.z - half);
      box.max.set(b.base.x + half, y0 + b.h, b.base.z + half);
      if (ray.intersectBox(box, hit)) {
        const d = hit.distanceTo(ray.origin);
        if (d < bestD) {
          bestD = d;
          best = b.slug;
        }
      }
    }
    const hh = (HUB_FOOT * cell) / 2;
    box.min.set(hubBase.x - hh, hubBase.y, hubBase.z - hh);
    box.max.set(hubBase.x + hh, hubBase.y + hubH, hubBase.z + hh);
    if (ray.intersectBox(box, hit)) {
      const d = hit.distanceTo(ray.origin);
      if (d < bestD) {
        bestD = d;
        best = HUB_ID;
      }
    }
    return best ? { slug: best, distance: bestD } : null;
  }

  function pick(ndcX: number, ndcY: number): string | null {
    ndc.set(ndcX, ndcY);
    raycaster.setFromCamera(ndc, opts.camera());
    return raycast(raycaster.ray)?.slug ?? null;
  }

  function hover(slug: string | null) {
    if (slug === hoverSlug) return;
    if (focusedSlug) slug = null; // no hover lift inside a room view
    if (hoverSlug === HUB_ID) hubHoverTo = 0;
    else if (hoverSlug) {
      const b = bySlug.get(hoverSlug);
      if (b) b.hoverTo = 0;
    }
    hoverSlug = slug;
    if (slug === HUB_ID) hubHoverTo = 1;
    else if (slug) {
      const b = bySlug.get(slug);
      if (b) b.hoverTo = 1;
    }
    opts.onHover?.(slug);
    kick();
  }

  /* ------------------------------------------------------------------ construction + vote growth */
  function construct(slugOrRoom: string | LiveRoom): number {
    let slug: string;
    if (typeof slugOrRoom === "string") slug = slugOrRoom;
    else {
      slug = slugOrRoom.slug;
      if (!bySlug.has(slug)) update([...blocks.map((b) => b.room), slugOrRoom]);
    }
    const b = bySlug.get(slug);
    if (!b) return 0;
    const t = now();
    if (b.buildT0 >= 0) return Math.max(0, BUILD_MS - (t - b.buildT0));
    b.buildT0 = t;
    b.build = 0;
    writeBlock(b);
    flush();
    kick();
    return BUILD_MS;
  }

  function grow(slug: string, floors: number) {
    const b = bySlug.get(slug);
    if (!b) return;
    const f = Math.max(1, Math.min(24, Math.round(floors)));
    const up = f > b.floors;
    b.floors = f;
    b.hFrom = b.h;
    b.hTo = blockHeight(f, cell);
    b.growT0 = now();
    if (up) b.flash = 1;
    kick();
    if (focusedSlug === slug) placeRoomView(b);
  }

  /* ------------------------------------------------------------------ room view (hologram panel + mainframe) */
  let focusedSlug: string | null = null;
  let savedCam: unknown = null;
  let panel: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; t0: number; dir: 1 | -1; ms: number; slug: string } | null = null;
  const textures = new Map<string, THREE.Texture>();
  const loader = new THREE.TextureLoader();
  const panelGeo = new THREE.PlaneGeometry(1, 1);

  function syncFocusUniform() {
    const b = focusedSlug ? bySlug.get(focusedSlug) : null;
    blockMat.uniforms.uFocus.value = b ? b.idx : -1;
  }

  function textureFor(room: LiveRoom, onReady: () => void): THREE.Texture | null {
    const key = room.versionId;
    const cached = textures.get(key);
    if (cached) return cached;
    const url = room.thumbUrl2x || room.thumbUrl || room.artUrl;
    if (!url) return null;
    const tex = loader.load(url, () => onReady());
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    textures.set(key, tex);
    return tex;
  }

  function stepPanel(t: number): boolean {
    if (!panel) return false;
    const u = clamp01((t - panel.t0) / panel.ms);
    const r = panel.dir > 0 ? expoOut(u) : 1 - u * u;
    panel.mat.uniforms.uReveal.value = r;
    if (u >= 1 && panel.dir < 0) {
      root.remove(panel.mesh);
      panel.mat.dispose();
      panel = null;
      return true;
    }
    return u < 1;
  }

  /** Panel stands in the block, facing the camera horizontally; the mainframe pillar stands in front of it. */
  function placeRoomView(b: Block) {
    if (!panel) return;
    const cam = opts.camera();
    const size = Math.max(FOOT * cell * 1.55, 0.9 * cell);
    const cy = b.base.y + Math.max(b.h * 0.5, size * 0.55);
    panel.mesh.position.set(b.base.x, cy, b.base.z);
    panel.mesh.scale.set(size, size, 1);
    v3.set(cam.position.x, cy, cam.position.z);
    panel.mesh.lookAt(v3);
    // mainframe: map the room's mainframe box (512 canvas) to the panel's local x, stand it in front
    const mf = b.room.mainframe;
    const u = mf ? (mf.x + mf.w / 2) / 512 - 0.5 : 0.25;
    const right = v3.set(1, 0, 0).applyQuaternion(panel.mesh.quaternion);
    const fwdX = cam.position.x - b.base.x;
    const fwdZ = cam.position.z - b.base.z;
    const fl = Math.hypot(fwdX, fwdZ) || 1;
    pillar.x = b.base.x + right.x * u * size + (fwdX / fl) * FOOT * cell * 0.75;
    pillar.z = b.base.z + right.z * u * size + (fwdZ / fl) * FOOT * cell * 0.75;
    pillar.y = groundY(pillar.x, pillar.z);
    pillar.h = BASE_H * cell * 1.1;
    pillar.w = 0.09 * cell;
    writePillar();
  }

  async function focus(slug: string | null): Promise<void> {
    if (slug === focusedSlug) return;
    if (slug === HUB_ID) slug = null;
    const cam3 = opts.camera3;
    if (!slug) {
      if (!focusedSlug) return;
      const leaving = focusedSlug;
      focusedSlug = null;
      syncFocusUniform();
      pillar.to = 0;
      if (panel && panel.slug === leaving) {
        panel.dir = -1;
        panel.t0 = now();
        panel.ms = 380;
      }
      cam3?.setInputLocked?.(false);
      opts.onRoomView?.(null);
      kick();
      const s = savedCam;
      savedCam = null;
      if (cam3 && s != null) await cam3.setState(s, { ms: 1000 });
      return;
    }
    const b = bySlug.get(slug);
    if (!b) return;
    hover(null);
    if (!focusedSlug && cam3) savedCam = cam3.getState();
    // drop any previous panel instantly
    if (panel) {
      root.remove(panel.mesh);
      panel.mat.dispose();
      panel = null;
    }
    focusedSlug = slug;
    syncFocusUniform();
    cam3?.setInputLocked?.(true);
    kick();
    const center = { x: b.base.x, y: b.base.y + Math.max(b.h * 0.5, cell * 0.45), z: b.base.z };
    if (cam3) await cam3.flyTo(center, { distance: cell * 2.6, tilt: 0.62, ms: 1150 });
    if (focusedSlug !== slug) return; // closed or switched during the flight
    const mat = new THREE.ShaderMaterial({
      vertexShader: PANEL_VERT,
      fragmentShader: PANEL_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uMap: { value: null },
        uHasMap: { value: 0 },
        uTime: time,
        uReveal: { value: 0 },
        uBlue: { value: COLORS.blue },
        uIce: { value: COLORS.ice },
      },
    });
    const tex = textureFor(b.room, () => {
      mat.uniforms.uHasMap.value = 1;
      requestRender();
    });
    if (tex) {
      mat.uniforms.uMap.value = tex;
      if (tex.image && (tex.image as HTMLImageElement).complete) mat.uniforms.uHasMap.value = 1;
    }
    const mesh = new THREE.Mesh(panelGeo, mat);
    mesh.name = "holo-blocks:room-panel";
    mesh.renderOrder = 4;
    root.add(mesh);
    panel = { mesh, mat, t0: now(), dir: 1, ms: 900, slug };
    placeRoomView(b);
    pillar.to = 1;
    opts.onRoomView?.(slug);
    kick();
  }

  function click(ndcX: number, ndcY: number): boolean {
    if (!focusedSlug || pillar.on < 0.5) return false;
    ndc.set(ndcX, ndcY);
    raycaster.setFromCamera(ndc, opts.camera());
    const r = pillar.w * 2.2; // generous hotspot
    box.min.set(pillar.x - r, pillar.y, pillar.z - r);
    box.max.set(pillar.x + r, pillar.y + pillar.h * 1.15, pillar.z + r);
    if (raycaster.ray.intersectBox(box, hit)) {
      opts.onOpenProfile?.(focusedSlug);
      return true;
    }
    return false;
  }

  /** CSS-px screen point of the mainframe pillar's top (for its DOM label) */
  function mainframeAnchor(): { x: number; y: number } | null {
    if (!focusedSlug || pillar.on < 0.05) return null;
    return project(pillar.x, pillar.y + pillar.h * 1.12, pillar.z);
  }

  /* ------------------------------------------------------------------ queries */
  function project(x: number, y: number, z: number): { x: number; y: number } | null {
    const vp = opts.viewport?.() ?? (typeof window !== "undefined" ? { width: window.innerWidth, height: window.innerHeight } : null);
    if (!vp) return null;
    v3.set(x, y, z).project(opts.camera());
    if (v3.z > 1 || v3.z < -1) return null;
    return { x: (v3.x * 0.5 + 0.5) * vp.width, y: (-v3.y * 0.5 + 0.5) * vp.height };
  }

  function info(slug: string): BlockInfo | null {
    if (slug === HUB_ID) {
      return {
        slug, name: "Tribe Center", category: "Vibe Tribe hub", floors: 1, netVotes: 0, gold: false,
        base: { ...hubBase }, top: { x: hubBase.x, y: hubBase.y + hubH + hubHover * LIFT * cell, z: hubBase.z },
      };
    }
    const b = bySlug.get(slug);
    if (!b) return null;
    return {
      slug, name: b.room.profile.name, category: b.room.profile.category, floors: b.floors, netVotes: b.room.netVotes,
      gold: b.gold > 0.5, base: { ...b.base }, top: { x: b.base.x, y: b.base.y + b.h + b.hover * LIFT * cell, z: b.base.z },
    };
  }

  function labelAnchor(slug: string) {
    const i = info(slug);
    return i ? project(i.top.x, i.top.y, i.top.z) : null;
  }

  /* ------------------------------------------------------------------ init */
  update(opts.rooms);

  const handle: BlocksHandle & { mainframeAnchor: typeof mainframeAnchor; step: typeof step } = {
    update,
    hover,
    pick,
    raycast,
    construct,
    grow,
    focus,
    get focused() {
      return focusedSlug;
    },
    click,
    labelAnchor,
    mainframeAnchor,
    info,
    all: () => blocks.map((b) => info(b.slug)!),
    setSponsored(slugs) {
      sponsored = new Set(slugs);
      for (const b of blocks) {
        b.gold = sponsored.has(b.slug) ? 1 : 0;
        writeBlock(b);
      }
      flush();
      requestRender();
    },
    setTier(t) {
      tier = t;
      blockMat.uniforms.uDetail.value = t >= 2 ? 1 : 0;
      ringMesh.visible = t >= 1;
      requestRender();
    },
    highlight(slugs) {
      highlightSet = slugs ? new Set(slugs) : null;
      for (const b of blocks) b.dimTo = highlightSet && !highlightSet.has(b.slug) ? 1 : 0;
      kick();
    },
    step,
    dispose() {
      unsubFrame?.();
      if (raf) cancelAnimationFrame(raf);
      if (animating) opts.setAnimating?.(false);
      animating = false;
      layerRoot.remove(root);
      blockMesh.geometry.dispose();
      poolMesh.geometry.dispose();
      blockMesh.dispose();
      poolMesh.dispose();
      boxGeo.dispose();
      poolGeo.dispose();
      panelGeo.dispose();
      blockMat.dispose();
      poolMat.dispose();
      ringMesh.geometry.dispose();
      (ringMesh.material as THREE.Material).dispose();
      panel?.mat.dispose();
      textures.forEach((t) => t.dispose());
      textures.clear();
    },
  };
  handle.setTier(tier);
  return handle;
}

export type BlocksHandleExt = ReturnType<typeof mountBlocks> & {
  mainframeAnchor: () => { x: number; y: number } | null;
};

/** Minimal non-indexed merge (position, normal, uv, aRing) — avoids pulling the examples/ BufferGeometryUtils. */
function mergeGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  const names = ["position", "normal", "uv", "aRing"] as const;
  const out = new THREE.BufferGeometry();
  for (const n of names) {
    const size = flat[0].attributes[n].itemSize;
    const total = flat.reduce((s, g) => s + g.attributes[n].count * size, 0);
    const arr = new Float32Array(total);
    let o = 0;
    for (const g of flat) {
      arr.set(g.attributes[n].array as Float32Array, o);
      o += g.attributes[n].count * size;
    }
    out.setAttribute(n, new THREE.BufferAttribute(arr, size));
  }
  flat.forEach((g, i) => g !== parts[i] && g.dispose());
  return out;
}

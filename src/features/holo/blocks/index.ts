/**
 * H-3 — BRANDS ON THE MAP.
 *
 *   const blocks = mountBlocks(layerRoot, { rooms, tier, camera, requestRender, setAnimating, onFrame, camera3 })
 *
 * Draw calls: 1 InstancedMesh for every building part (room bodies + setback crowns + antennas + the Tribe
 * Center hub + the mainframe pillar), 1 InstancedMesh for every light pool, 1 InstancedMesh for the brand-name
 * holograms (one canvas atlas), 1 merged mesh for the hub rings + beam, and 1 hologram panel only while a room
 * view is open. Zero per-frame allocations; animations run on wall-clock time (performance.now) so slow
 * machines stay in sync; ambient motion is the shared uTime uniform.
 */
import { dnUniformsFrom } from "../daynight/glsl";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { seasonUniforms } from "../season/uniforms";
import type { LiveRoom } from "@/lib/rooms";
import type { BlockInfo, BlocksHandle, BlocksOptions, P3, Tier } from "./types";
import {
  BLOCK_FRAG,
  BLOCK_VERT,
  LABEL_FRAG,
  LABEL_VERT,
  PANEL_FRAG,
  PANEL_VERT,
  POOL_FRAG,
  POOL_VERT,
  RING_FRAG,
  RING_VERT,
  SIGN_FRAG,
  SIGN_VERT,
} from "./shaders";
import { drawSignAtlas, signGrid } from "./signs";
import { createDistricts, districtsOf, PLATE_W } from "./districts";
import { createStreams, type StreamKind } from "./streams";
import { ARCH, CELL, CROWN_H, DEFAULT_SPONSORED, brandLayout, frontYard, brandSectors, brandSpec, HUB_FOOT, HUB_ID, blockHeight, buildingStyle, clamp01, defaultCellToWorld, expoOut, floorsFor, seedOf } from "./layout";
import { createStorefronts, type StoreSpec } from "./storefront";

export type * from "./types";
export { floorsFor, blockHeight, CELL, HUB_ID } from "./layout";

const SLOT_HUB = 0;
const SLOT_PILLAR = 1;
const FIRST = 2;


export const BUILD_MS = 2600;
export const GROW_MS = 1300;
const LIFT = 0.12; // hover lift, fraction of a cell

/** the brief palette (p.8): Canvas #10151D, Outline #F4F1E9, Signs #F2C06B, Active #72C6BD, Shadows #566675 */
const COLORS = {
  shadow: new THREE.Color("#566675"),
  outline: new THREE.Color("#F4F1E9"),
  gold: new THREE.Color("#F2C06B"),
  active: new THREE.Color("#72C6BD"),
  activeHi: new THREE.Color("#9FD8D1"),
};
/** zoom LOD in metres-per-CSS-px x 1000 at the focus: rooftop signs below SIGN_NEAR, all names up to MID_FAR, premium only beyond */
const SIGN_NEAR = 250;
const MID_FAR = 1100;
/** zoomed in closer than this (same unit), a building that hides a brand's fascia sign turns into an x-ray shell */
const FASCIA_GHOST = 420;

/** silhouette: 0 plain, 1 setback crown, 2 antenna, 3 crown + antenna (sponsors always 3) */
type Style = 0 | 1 | 2 | 3;

type Block = {
  slug: string;
  room: LiveRoom;
  idx: number;
  base: P3;
  w: number;
  d: number;
  style: Style;
  floors: number;
  h: number;
  hFrom: number;
  hTo: number;
  growT0: number;
  build: number;
  buildT0: number; // <0 = not building
  /** F-1: this build's duration (ms) and floor steps (0 = one smooth scan) */
  buildMs: number;
  buildSteps: number;
  hover: number;
  hoverTo: number;
  /** declutter: 1 = its name / sign may show (screen-space collision + occlusion), 0 = hidden this view */
  lbl: number;
  /** x-ray: this block stands in front of another brand from the current camera -> ghost shell, no clicks */
  ghost: number;
  ghostTo: number;
  flash: number;
  dim: number;
  dimTo: number;
  gold: number;
  /** order among the premium (gold) blocks: far-zoom labels alternate sides */
  goldIdx: number;
  /** brand primary colour (accent stripe), null = none */
  brand: THREE.Color | null;
  seed: number;
  /** storefront archetype + variation (./storefront) and what its parts were last written with */
  spec: StoreSpec;
  shapeSlot: number;
  shapeH: number;
  shapeX: number;
  shapeZ: number;
  shapeW: number;
  shapeSpec: StoreSpec | null;
};

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
/** the map's bloom (medium+ tiers) roughly doubles perceived emission */
const gainFor = (t: Tier) => (t >= 2 ? 0.72 : 1);

export function mountBlocks(layerRoot: THREE.Object3D, opts: BlocksOptions): BlocksHandle {
  const cell = opts.cellSize ?? CELL;
  const cellToWorld = opts.cellToWorld ?? defaultCellToWorld(cell);
  const groundY = opts.groundY ?? (() => 0);
  let tier: Tier = opts.tier ?? 3;
  let sponsored = new Set(opts.sponsored ?? DEFAULT_SPONSORED);
  const time = opts.timeUniform ?? { value: 0 };
  const ownsTime = !opts.timeUniform;
  const gain = { value: gainFor(tier) };
  /** waving names (Kevin): off with reduced motion */
  const wave = { value: typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? 0 : 1 };
  /** the map's entry reveal (shared uniform on the layer root); 1 = everything built when there is none */
  const reveal: { value: number } = (layerRoot.userData?.holoShared as { uReveal?: { value: number } } | undefined)?.uReveal ?? { value: 1 };
  const requestRender = () => opts.requestRender?.();
  /** D-1 day/night (sweep, light, shadow) uniforms from the map's shared block (night defaults in harnesses) */
  const dn = dnUniformsFrom(layerRoot.userData?.holoShared as Record<string, THREE.IUniform> | undefined);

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
      ...seasonUniforms, // F-2 snow caps
      uTime: time,
      uGain: gain,
      uLift: { value: LIFT * cell },
      uFocus: { value: -1 },
      uCap: { value: 1 },
      uDetail: { value: tier >= 2 ? 1 : 0 },
      uBody: { value: COLORS.shadow },
      uOutline: { value: COLORS.outline },
      uGold: { value: COLORS.gold },
      uActive: { value: COLORS.active },
      uCutIdx: { value: -1 },
      uCutY: { value: 1e6 },
      uReveal: reveal,
      // D-1 day/night: the map's shared uniforms (night defaults when mounted without the map)
      ...dn,
    },
  });
  const poolMat = new THREE.ShaderMaterial({
    vertexShader: POOL_VERT,
    fragmentShader: POOL_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: time, uGain: gain, uBlue: { value: COLORS.active }, uGold: { value: COLORS.gold }, ...dn },
  });
  const labelCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  const labelTex = labelCanvas ? new THREE.CanvasTexture(labelCanvas) : null;
  if (labelTex) {
    labelTex.colorSpace = THREE.SRGBColorSpace;
    // names are drawn at a constant screen size: no mip chain needed (saves a third of the atlas memory)
    labelTex.generateMipmaps = false;
    labelTex.minFilter = THREE.LinearFilter;
  }
  const labelMat = new THREE.ShaderMaterial({
    vertexShader: LABEL_VERT,
    fragmentShader: LABEL_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: false, // whole names only: occlusion is decided on the CPU (declutter), never a half-cut label
    uniforms: {
      uMap: { value: labelTex },
      uRows: { value: 1 },
      uPx: { value: 150 },
      uViewportH: { value: 900 },
      uSignNear: { value: SIGN_NEAR },
      uMidFar: { value: MID_FAR },
      uLift: { value: LIFT * cell },
      uFocusDist: { value: 1e6 },
      uTime: time,
      uGain: gain,
      uReveal: reveal,
      ...dn,
      uWave: wave,
    },
  });
  // rooftop signs: logo + brand name in Signs gold on a dark plate (one atlas, one instanced mesh)
  const signCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  const signTex = signCanvas ? new THREE.CanvasTexture(signCanvas) : null;
  if (signTex) {
    signTex.colorSpace = THREE.SRGBColorSpace;
    signTex.anisotropy = 8;
  }
  const signMat = new THREE.ShaderMaterial({
    vertexShader: SIGN_VERT,
    fragmentShader: SIGN_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: signTex },
      uRows: { value: 1 },
      uCols: { value: 2 },
      uSignNear: labelMat.uniforms.uSignNear,
      uFocusDist: labelMat.uniforms.uFocusDist,
      uLift: { value: LIFT * cell },
      uGain: gain,
      uReveal: reveal,
      uTime: time,
      uWave: wave,
    },
  });

  /* STOREFRONTS: every brand building is a storefront of its archetype (2 instanced calls for all of them) */
  const stores = createStorefronts({
    cell,
    tier,
    lod: { mid: MID_FAR * 0.8, near: SIGN_NEAR * 1.6 },
    uniforms: {
      uTime: time,
      uGain: gain,
      uReveal: reveal,
      uLift: blockMat.uniforms.uLift,
      uFocus: blockMat.uniforms.uFocus,
      uCutIdx: blockMat.uniforms.uCutIdx,
      uCutY: blockMat.uniforms.uCutY,
      uFocusDist: labelMat.uniforms.uFocusDist,
      uDayLight: dn.uDayLight as never,
      uSunDir: dn.uSunDir as never,
      uSunCol: dn.uSunCol as never,
      uAmbCol: dn.uAmbCol as never,
      uSign: signMat.uniforms.uMap,
      season: seasonUniforms as unknown as Record<string, { value: unknown }>,
    },
  });
  stores.onTexture(() => requestRender());

  const districts = createDistricts(labelMat.uniforms.uFocusDist, dn);
  const streams = createStreams(() => cap, time, gain, reveal);
  let streamOf = new Map<string, StreamKind>();
  root.add(districts.mesh);

  /* ------------------------------------------------------------------ instanced meshes */
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  boxGeo.translate(0, 0.5, 0); // y spans 0..1 so scale.y = height
  const poolGeo = new THREE.PlaneGeometry(1, 1);
  poolGeo.rotateX(-Math.PI / 2);
  const labelGeo = new THREE.PlaneGeometry(1, 1);
  const signGeo = new THREE.PlaneGeometry(1, 1);

  // capacity = buildings; the part mesh holds 3 * cap instances (body i, crown i + cap, antenna i + 2cap)
  let cap = 0;
  let partMesh: THREE.InstancedMesh | null = null;
  let poolMesh: THREE.InstancedMesh | null = null;
  let labelMesh: THREE.InstancedMesh | null = null;
  let signMesh: THREE.InstancedMesh | null = null;
  let aState!: THREE.InstancedBufferAttribute;
  let aBrand!: THREE.InstancedBufferAttribute;
  let aGhost!: THREE.InstancedBufferAttribute;
  let aLab2!: THREE.InstancedBufferAttribute;
  let aSign!: THREE.InstancedBufferAttribute;
  let aMeta!: THREE.InstancedBufferAttribute;
  let aPool!: THREE.InstancedBufferAttribute;
  let aLab!: THREE.InstancedBufferAttribute;

  function alloc(n: number) {
    if (partMesh && poolMesh && labelMesh && signMesh) {
      root.remove(partMesh, poolMesh, labelMesh, signMesh);
      for (const m of [partMesh, poolMesh, labelMesh, signMesh]) {
        m.geometry.dispose();
        m.dispose();
      }
    }
    cap = n;
    blockMat.uniforms.uCap.value = cap;
    const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, count: number, name: string, order: number) => {
      const m = new THREE.InstancedMesh(geo.clone(), mat, count);
      m.name = name;
      m.frustumCulled = false;
      m.renderOrder = order;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      (m.instanceMatrix.array as Float32Array).fill(0);
      return m;
    };
    const attr = (count: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    partMesh = mk(boxGeo, blockMat, cap * 3, "holo-blocks:buildings", 2);
    poolMesh = mk(poolGeo, poolMat, cap, "holo-blocks:pools", 1);
    labelMesh = mk(labelGeo, labelMat, cap, "holo-blocks:labels", 5);
    signMesh = mk(signGeo, signMat, cap, "holo-blocks:signs", 4);
    aState = attr(cap * 3);
    aBrand = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3 * 3), 3);
    aGhost = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 1);
    aLab2 = attr(cap);
    aSign = attr(cap);
    aMeta = attr(cap * 3);
    aPool = attr(cap);
    aLab = attr(cap);
    partMesh.geometry.setAttribute("aState", aState);
    partMesh.geometry.setAttribute("aMeta", aMeta);
    poolMesh.geometry.setAttribute("aPool", aPool);
    labelMesh.geometry.setAttribute("aLab", aLab);
    labelMesh.geometry.setAttribute("aLab2", aLab2);
    partMesh.geometry.setAttribute("aBrand", aBrand);
    partMesh.geometry.setAttribute("aGhost", aGhost);
    signMesh.geometry.setAttribute("aSign", aSign);
    labelMesh.visible = !!labelTex;
    signMesh.visible = !!signTex;
    root.add(poolMesh, partMesh, signMesh, labelMesh, streams.ensure(), ...stores.ensure(cap));
  }

  /* ------------------------------------------------------------------ hub rings + beam (one mesh) */
  const hubBase = (() => {
    const a = cellToWorld(0, 0);
    const b = cellToWorld(1, 1);
    const x = (a.x + b.x) / 2;
    const z = (a.z + b.z) / 2;
    return { x, y: groundY(x, z), z };
  })();
  const hubH = ARCH.h * cell;
  const beamH = cell * 6;
  const ringMat = new THREE.ShaderMaterial({
    vertexShader: RING_VERT,
    fragmentShader: RING_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: time, uGain: gain, uBlueHi: { value: COLORS.active }, uIce: { value: COLORS.outline }, uBeamH: { value: beamH }, uGlow: { value: 0.75 }, uNearHub: { value: 1 } },
  });
  const ringMesh = (() => {
    const parts: THREE.BufferGeometry[] = [];
    [0.95, 1.25, 1.6].forEach((r, i) => {
      const g = new THREE.RingGeometry(r * cell - 0.05 * cell, r * cell, 96, 1);
      g.rotateX(-Math.PI / 2);
      g.translate(0, (0.15 + i * 0.42) * cell, 0);
      // uv.x = angle 0..1, uv.y = radial 0..1
      const pos = g.attributes.position;
      const uv = g.attributes.uv;
      for (let k = 0; k < pos.count; k++) {
        const px = pos.getX(k);
        const pz = pos.getZ(k);
        uv.setXY(k, (Math.atan2(pz, px) / (Math.PI * 2) + 1) % 1, (Math.hypot(px, pz) - (r - 0.05) * cell) / (0.05 * cell));
      }
      g.setAttribute("aRing", new THREE.Float32BufferAttribute(new Array(pos.count).fill(0).flatMap(() => [0, i]), 2));
      parts.push(g);
    });
    const beam = new THREE.CylinderGeometry(0.32 * cell, 0.5 * cell, beamH, 32, 1, true);
    beam.translate(0, beamH / 2, 0);
    beam.setAttribute("aRing", new THREE.Float32BufferAttribute(new Array(beam.attributes.position.count).fill(0).flatMap(() => [1, 0]), 2));
    parts.push(beam);
    const merged = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)), false)!;
    parts.forEach((p) => p.dispose());
    const m = new THREE.Mesh(merged, ringMat);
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
  let count = FIRST; // building count incl. hub + pillar slots
  const pillar = { on: 0, to: 0, x: 0, y: 0, z: 0, h: 0, w: 0 };
  let hubHover = 0;
  let hubHoverTo = 0;
  let highlightSet: Set<string> | null = null;
  let focusedSlug: string | null = null;
  /** C-3 room cut */
  let cutSlug: string | null = null;
  let cutAmt = 0;

  function writeMatrix(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number) {
    const e = mesh.instanceMatrix.array as Float32Array;
    const o = i * 16;
    e[o] = sx; e[o + 1] = 0; e[o + 2] = 0; e[o + 3] = 0;
    e[o + 4] = 0; e[o + 5] = sy; e[o + 6] = 0; e[o + 7] = 0;
    e[o + 8] = 0; e[o + 9] = 0; e[o + 10] = sz; e[o + 11] = 0;
    e[o + 12] = x; e[o + 13] = y; e[o + 14] = z; e[o + 15] = 1;
  }
  function writePart(i: number, hover: number, build: number, gold: number, dim: number, floorH: number, kind: number, flash: number, seed: number) {
    const s = aState.array as Float32Array;
    const m = aMeta.array as Float32Array;
    const o = i * 4;
    s[o] = hover; s[o + 1] = build; s[o + 2] = gold; s[o + 3] = dim;
    m[o] = floorH; m[o + 1] = kind; m[o + 2] = flash; m[o + 3] = seed;
  }
  const crownH = () => CROWN_H * cell;
  function topOf(b: Block) {
    return b.h + (b.style & 1 ? crownH() : 0);
  }

  function writeBrand(i: number, c: THREE.Color | null) {
    const a = aBrand.array as Float32Array;
    for (const k of [i, i + cap, i + 2 * cap]) {
      a[k * 3] = c ? c.r : 0;
      a[k * 3 + 1] = c ? c.g : 0;
      a[k * 3 + 2] = c ? c.b : 0;
    }
  }
  function writeBlock(b: Block) {
    if (!partMesh || !poolMesh || !labelMesh || !signMesh) return;
    const i = b.idx;
    writeBrand(i, b.brand);
    const gh = aGhost.array as Float32Array;
    gh[i] = gh[i + cap] = gh[i + 2 * cap] = b.ghost;
    const topBuild = clamp01((b.build - 0.82) / 0.18);
    // the glass block is gone: the storefront layer draws the building (slots stay for the hub / pillar layout)
    writeMatrix(partMesh, i, 0, -1e4, 0, 0, 0, 0);
    writeMatrix(partMesh, i + cap, 0, -1e4, 0, 0, 0, 0);
    writeMatrix(partMesh, i + 2 * cap, 0, -1e4, 0, 0, 0, 0);
    if (b.shapeSlot !== i || b.shapeH !== b.h || b.shapeX !== b.base.x || b.shapeZ !== b.base.z || b.shapeW !== b.w || b.shapeSpec !== b.spec) {
      b.shapeSlot = i;
      b.shapeH = b.h;
      b.shapeX = b.base.x;
      b.shapeZ = b.base.z;
      b.shapeW = b.w;
      b.shapeSpec = b.spec;
      stores.shape(i, b.spec, b.base.x, b.base.y, b.base.z, b.w, b.d, b.h, crownH());
    }
    stores.state(i, b.hover, b.build, b.gold, b.dim, b.ghost, b.flash, b.base.y, topOf(b));
    // pool: wider + brighter for taller blocks; while building it swells in with the scan line
    const p = aPool.array as Float32Array;
    const o = i * 4;
    const tall = Math.min(1.2, 0.75 + 0.07 * (b.floors - 1));
    const r = Math.max(b.w, b.d) * (2.7 + 0.12 * Math.min(8, b.floors - 1));
    writeMatrix(poolMesh, i, b.base.x, b.base.y + 0.03 * cell, b.base.z, r, 1, r);
    p[o] = tall * (0.2 + 0.8 * b.build) + b.flash * 0.5; p[o + 1] = b.gold; p[o + 2] = b.hover; p[o + 3] = b.dim;
    // name hologram above the roof (hidden while building and in a room view)
    const l = aLab.array as Float32Array;
    writeMatrix(labelMesh, i, b.base.x, b.base.y, b.base.z, 1, 1, 1);
    const cutHide = cutSlug === b.slug && cutAmt > 0 ? 1 : 0;
    l[o] = i; l[o + 1] = b.hover; l[o + 2] = focusedSlug || cutHide || !b.lbl ? 1 : Math.max(b.dim, 1 - topBuild); l[o + 3] = topOf(b) + signH(b) + cell * 0.08;
    const l2 = aLab2.array as Float32Array;
    l2[o] = b.gold; l2[o + 1] = b.goldIdx; l2[o + 2] = 0; l2[o + 3] = 0;
    // rooftop sign: on the roof (crown included), as wide as the building
    writeMatrix(signMesh, i, b.base.x, b.base.y + b.hover * LIFT * cell, b.base.z, 1, 1, 1);
    const sg = aSign.array as Float32Array;
    sg[o] = i; sg[o + 1] = signW(b); sg[o + 2] = topOf(b) + cell * 0.03; sg[o + 3] = cutHide || focusedSlug === b.slug || !b.lbl ? 0 : topBuild * (1 - b.dim * 0.7);
    // data stream above the sign while the brand is live / has people in it
    const sk = streamOf.get(b.slug);
    const kind = !sk || focusedSlug || cutHide || b.dim > 0.5 || topBuild < 0.99 ? 0 : sk === "launch" ? 2 : 1;
    streams.write(i, kind, b.base.x, b.base.y, b.base.z, topOf(b) + signH(b) + cell * 0.05, b.seed);
  }
  const signW = (b: Block) => Math.max(b.w, b.d) * 1.0;
  const signH = (b: Block) => signW(b) * 0.25 + cell * 0.03;

  function clearSlot(i: number) {
    if (!partMesh || !poolMesh || !labelMesh) return;
    for (const k of [i, i + cap, i + 2 * cap]) writeMatrix(partMesh, k, 0, -1e4, 0, 0, 0, 0);
    if (stores.capacity > i) stores.clear(i);
    writeMatrix(poolMesh, i, 0, -1e4, 0, 0, 0, 0);
    (aLab.array as Float32Array)[i * 4 + 2] = 1;
    if (signMesh) writeMatrix(signMesh, i, 0, -1e4, 0, 0, 0, 0);
    if (aSign) (aSign.array as Float32Array)[i * 4 + 3] = 0;
  }

  /* the arch's LED sign: VIBE TRIBE in a gold dot matrix on both faces of the lintel */
  let ledSign: THREE.Mesh[] | null = null;
  function makeLedTexture(): THREE.CanvasTexture {
    const LW = 150, LH = 22, S = 8; // low-res text -> one lit dot per pixel
    const lo = document.createElement("canvas");
    lo.width = LW; lo.height = LH;
    const lc = lo.getContext("2d")!;
    lc.fillStyle = "#000"; lc.fillRect(0, 0, LW, LH);
    lc.fillStyle = "#fff"; lc.textAlign = "center"; lc.textBaseline = "middle";
    lc.font = "900 15px Arial, Helvetica, sans-serif";
    lc.fillText("VIBE  TRIBE", LW / 2 + 9, LH / 2 + 1);
    // the mark: a small arch
    lc.fillRect(8, 5, 3, 13); lc.fillRect(17, 5, 3, 13); lc.fillRect(8, 5, 12, 3);
    const px = lc.getImageData(0, 0, LW, LH).data;
    const hi = document.createElement("canvas");
    hi.width = LW * S; hi.height = LH * S;
    const hc = hi.getContext("2d")!;
    hc.fillStyle = "#10151D"; hc.fillRect(0, 0, hi.width, hi.height);
    for (let y = 0; y < LH; y++)
      for (let x = 0; x < LW; x++) {
        const on = px[(y * LW + x) * 4] > 110;
        hc.fillStyle = on ? "#F2C06B" : "rgba(86,102,117,0.22)";
        hc.beginPath(); hc.arc(x * S + S / 2, y * S + S / 2, on ? S * 0.4 : S * 0.2, 0, Math.PI * 2); hc.fill();
      }
    const tex = new THREE.CanvasTexture(hi);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    return tex;
  }
  function placeLed(x: number, y: number, z: number, w: number, h: number, halfDepth: number) {
    if (typeof document === "undefined") return;
    if (!ledSign) {
      const mat = new THREE.MeshBasicMaterial({ map: makeLedTexture(), toneMapped: false, color: 0xcfcfcf, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
      const geo = new THREE.PlaneGeometry(1, 1);
      ledSign = [new THREE.Mesh(geo, mat), new THREE.Mesh(geo, mat)];
      ledSign[1].rotation.y = Math.PI;
      for (const m of ledSign) { m.renderOrder = 3; root.add(m); }
    }
    ledSign[0].position.set(x, y, z + halfDepth);
    ledSign[1].position.set(x, y, z - halfDepth);
    for (const m of ledSign) m.scale.set(w, h, 1);
  }

  function writeHub() {
    if (!partMesh || !poolMesh || !labelMesh || !signMesh) return;
    const w = HUB_FOOT * cell;
    writeBrand(SLOT_HUB, null);
    writeBrand(SLOT_PILLAR, null);
    writeMatrix(signMesh, SLOT_HUB, 0, -1e4, 0, 0, 0, 0);
    writeMatrix(signMesh, SLOT_PILLAR, 0, -1e4, 0, 0, 0, 0);
    (aSign.array as Float32Array)[SLOT_HUB * 4 + 3] = 0;
    (aSign.array as Float32Array)[SLOT_PILLAR * 4 + 3] = 0;
    const dim = focusedSlug ? 1 : 0;
    // THE ARCH (brief p.4: "the arch is the first landmark"): two pillars + a lintel across the 2x2 plaza,
    // facing south (the default view looks north through it). Three instances of the same box mesh.
    const lift = hubHover * LIFT * cell * 0.5;
    const pw = ARCH.pillar * cell;
    const span = ARCH.span * cell;
    const ah = ARCH.h * cell;
    const lt = ARCH.lintel * cell;
    const ad = ARCH.depth * cell;
    for (const side of [-1, 1]) {
      const slot = side < 0 ? SLOT_HUB : SLOT_HUB + cap;
      writeMatrix(partMesh, slot, hubBase.x + side * (span / 2 - pw / 2), hubBase.y + lift, hubBase.z, pw, ah - lt, ad);
      writePart(slot, hubHover, 1, 0, dim, ah, 1, 0, side < 0 ? 0.37 : 0.61);
    }
    writeMatrix(partMesh, SLOT_HUB + 2 * cap, hubBase.x, hubBase.y + ah - lt + lift, hubBase.z, span + pw * 0.5, lt, ad * 1.15);
    writePart(SLOT_HUB + 2 * cap, hubHover, 1, 0, dim, lt * 3, 1, 0, 0.83);
    placeLed(hubBase.x, hubBase.y + ah - lt / 2 + lift, hubBase.z, span * 0.92, lt * 0.72, (ad * 1.15) / 2 + 0.03 * cell);
    void w;
    const p = aPool.array as Float32Array;
    const r = HUB_FOOT * cell * 3.4;
    writeMatrix(poolMesh, SLOT_HUB, hubBase.x, hubBase.y + 0.03 * cell, hubBase.z, r, 1, r);
    p[0] = 0.7; p[1] = 0; p[2] = hubHover; p[3] = dim;
    (aLab.array as Float32Array)[2] = 1;
    (aLab.array as Float32Array)[SLOT_PILLAR * 4 + 2] = 1;
  }

  function writePillar() {
    if (!partMesh || !poolMesh) return;
    const vis = pillar.on;
    writeMatrix(partMesh, SLOT_PILLAR, pillar.x, pillar.y, pillar.z, pillar.w * vis + 1e-4, Math.max(1e-4, pillar.h * vis), pillar.w * vis + 1e-4);
    writePart(SLOT_PILLAR, 0, vis, 0, 0, pillar.h / 3 || 1, 2, 0, 0.71);
    writeMatrix(partMesh, SLOT_PILLAR + cap, 0, -1e4, 0, 0, 0, 0);
    writeMatrix(partMesh, SLOT_PILLAR + 2 * cap, 0, -1e4, 0, 0, 0, 0);
    const p = aPool.array as Float32Array;
    const o = SLOT_PILLAR * 4;
    writeMatrix(poolMesh, SLOT_PILLAR, pillar.x, pillar.y + 0.035 * cell, pillar.z, pillar.w * 7 * vis + 1e-4, 1, pillar.w * 7 * vis + 1e-4);
    p[o] = 1.1 * vis; p[o + 1] = 0; p[o + 2] = 0; p[o + 3] = 0;
  }

  function flush() {
    if (!partMesh || !poolMesh || !labelMesh || !signMesh) return;
    partMesh.count = cap * 3;
    poolMesh.count = count;
    labelMesh.count = count;
    signMesh.count = count;
    partMesh.instanceMatrix.needsUpdate = true;
    poolMesh.instanceMatrix.needsUpdate = true;
    labelMesh.instanceMatrix.needsUpdate = true;
    signMesh.instanceMatrix.needsUpdate = true;
    aBrand.needsUpdate = true;
    aGhost.needsUpdate = true;
    aLab2.needsUpdate = true;
    aSign.needsUpdate = true;
    streams.flush(count);
    stores.flush();
    aState.needsUpdate = true;
    aMeta.needsUpdate = true;
    aPool.needsUpdate = true;
    aLab.needsUpdate = true;
  }

  function writeAll() {
    for (const b of blocks) writeBlock(b);
    for (let i = count; i < cap; i++) clearSlot(i);
    writeHub();
    writePillar();
    flush();
  }

  /* ------------------------------------------------------------------ name hologram atlas */
  const LW = 512;
  const LH = 64;
  let labelKey = "";
  function drawLabels() {
    if (!labelCanvas || !labelTex) return;
    const key = cap + "|" + blocks.map((b) => `${b.idx}:${b.room.profile.name}:${b.gold}`).join(",");
    if (key === labelKey) return;
    labelKey = key;
    const rows = Math.ceil(cap / 2);
    labelCanvas.width = LW * 2;
    labelCanvas.height = LH * rows;
    labelMat.uniforms.uRows.value = rows;
    const g = labelCanvas.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, labelCanvas.width, labelCanvas.height);
    const css = getComputedStyle(document.documentElement);
    const mono = (css.getPropertyValue("--font-holo-mono") || "").trim();
    const fam = `${mono ? mono + ", " : ""}"JetBrains Mono", ui-monospace, monospace`;
    g.textBaseline = "middle";
    g.textAlign = "center";
    for (const b of blocks) {
      const x = (b.idx % 2) * LW + LW / 2;
      const y = Math.floor(b.idx / 2) * LH + LH / 2;
      const name = b.room.profile.name.toUpperCase();
      let size = 34;
      g.font = `700 ${size}px ${fam}`;
      // letter-spaced HUD caps; shrink long names to fit
      const spaced = name.split("").join(" ");
      while (g.measureText(spaced).width > LW - 90 && size > 16) g.font = `700 ${(size -= 2)}px ${fam}`;
      const tw = g.measureText(spaced).width;
      const col = b.gold ? "#F2C06B" : "#F4F1E9";
      // dark Canvas halo so names read over the city (no coloured glow)
      g.shadowColor = "rgba(7,9,13,0.95)";
      g.shadowBlur = 10;
      g.fillStyle = col;
      g.fillText(spaced, x + 9, y + 1);
      g.fillText(spaced, x + 9, y + 1);
      // square bullet + bracket ticks
      g.fillRect(x - tw / 2 - 16, y - 5, 10, 10);
      g.shadowBlur = 0;
      g.globalAlpha = 0.55;
      g.fillRect(x - tw / 2 - 26, y + 22, tw + 52, 2);
      g.globalAlpha = 1;
    }
    labelTex.needsUpdate = true;
  }

  /* ------------------------------------------------------------------ rooms in / out */
  function styleFor(slug: string, gold: number): { style: Style; w: number; d: number } {
    // C-2: no antennas any more (the rooftop sign takes the roof); a setback crown on about half the blocks
    const st = buildingStyle(slug, gold > 0.5, cell);
    return { style: (st.crown ? 1 : 0) as Style, w: st.w, d: st.d };
  }

  function brandColor(room: LiveRoom): THREE.Color | null {
    const hex = room.profile.brand?.primary;
    return hex && /^#[0-9a-f]{6}$/i.test(hex) ? new THREE.Color(hex) : null;
  }
  /** C-2: brands stand on the category ring (brandLayout), not on their raw grid cell */
  let layout = brandLayout(opts.rooms, cell);
  /** plot centre, moved back by the storefront's front yard (depth d) */
  const posOf = (room: LiveRoom, d: number) => {
    const p = layout.get(room.slug);
    const c = p ? { x: p.x, z: p.z } : cellToWorld(room.x, room.y);
    return { x: c.x, z: c.z + frontYard(d, cell) };
  };
  /** body height: vote floors + the storefront's base floors / flagship bonus */
  const heightOf = (floors: number, spec: StoreSpec) => blockHeight(floors, cell) + spec.hBonus * cell;
  /** restyle a block (kit / sponsor change): new spec, snap its height to the new base */
  function restyle(b: Block) {
    const spec = brandSpec(b.room, b.gold > 0.5);
    if (spec === b.spec) return;
    b.spec = spec;
    if (b.growT0 < 0) b.h = b.hFrom = b.hTo = heightOf(b.floors, spec);
  }
  function makeBlock(room: LiveRoom, idx: number): Block {
    const floors = floorsFor(room.netVotes);
    const gold = sponsored.has(room.slug) ? 1 : 0;
    const c = posOf(room, styleFor(room.slug, gold).d);
    const base = { x: c.x, y: groundY(c.x, c.z), z: c.z };
    const spec = brandSpec(room, gold > 0.5);
    const h = heightOf(floors, spec);
    stores.setArt(idx, room.thumbUrl || null);
    return {
      slug: room.slug, room, idx, base, ...styleFor(room.slug, gold), floors, h, hFrom: h, hTo: h, growT0: -1,
      build: 1, buildT0: -1, buildMs: BUILD_MS, buildSteps: 0, hover: 0, hoverTo: 0, lbl: 1, ghost: 0, ghostTo: 0, flash: 0, dim: 0, dimTo: 0, gold, goldIdx: 0, brand: brandColor(room), seed: seedOf(room.slug),
      spec, shapeSlot: -1, shapeH: -1, shapeX: 0, shapeZ: 0, shapeW: 0, shapeSpec: null,
    };
  }

  function update(rooms: LiveRoom[]) {
    layout = brandLayout(rooms, cell);
    declutterDirty = true;
    const seen = new Set<string>();
    for (const room of rooms) {
      seen.add(room.slug);
      const b = bySlug.get(room.slug);
      if (b) {
        const c = posOf(room, b.d);
        if (c.x !== b.base.x || c.z !== b.base.z) b.base = { x: c.x, y: groundY(c.x, c.z), z: c.z };
        b.room = room;
        b.brand = brandColor(room);
        restyle(b);
        const f = floorsFor(room.netVotes);
        if (f !== b.floors) grow(room.slug, f);
        continue;
      }
      if (count >= cap) alloc(Math.max(cap * 2, 16));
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
        stores.setArt(last.idx, last.room.thumbUrl || null);
      }
      blocks.pop();
      count--;
    }
    if (focusedSlug && !bySlug.has(focusedSlug)) void focus(null);
    applyDim(true);
    indexGold();
    drawLabels();
    drawSigns();
    {
      const sec = brandSectors(rooms, cell);
      districts.update(districtsOf(sec.sectors, sec.rings, cell));
    }
    writeAll();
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

  function approach(cur: number, to: number, k: number): number {
    return Math.abs(cur - to) > 0.002 ? cur + (to - cur) * k : to;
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
        const u = clamp01((t - b.buildT0) / b.buildMs);
        if (b.buildSteps > 1) {
          // F-1: floor by floor (each floor eases in, then holds a beat)
          const n = b.buildSteps;
          const k = Math.min(n - 1, Math.floor(u * n));
          const f = clamp01(((u * n - k) - 0.1) / 0.6);
          b.build = u >= 1 ? 1 : (k + 1 - Math.pow(1 - f, 3)) / n;
        } else b.build = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; // power2.inOut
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
      if (b.flash > 0) {
        b.flash *= Math.exp(-2.2 * dt);
        if (b.flash < 0.01) b.flash = 0;
        dirty = true;
      }
      if (b.hover !== b.hoverTo) {
        b.hover = approach(b.hover, b.hoverTo, kEase);
        dirty = true;
      }
      if (b.dim !== b.dimTo) {
        b.dim = approach(b.dim, b.dimTo, kDim);
        dirty = true;
      }
      if (b.ghost !== b.ghostTo) {
        b.ghost = approach(b.ghost, b.ghostTo, kEase);
        dirty = true;
      }
      if (dirty) {
        writeBlock(b);
        busy = true;
      }
    }
    if (hubHover !== hubHoverTo) {
      hubHover = approach(hubHover, hubHoverTo, kEase);
      writeHub();
      busy = true;
    }
    if (pillar.on !== pillar.to) {
      pillar.on = approach(pillar.on, pillar.to, 1 - Math.exp(-7 * dt));
      writePillar();
      busy = true;
    }
    if (panel) busy = stepPanel(t) || busy;
    if (busy) flush();
    else setAnim(false);
  }

  let unsubFrame: (() => void) | null = null;
  /** distance from the camera to the ground point it looks at (labels fade beyond it) */
  const fwd = new THREE.Vector3();
  let tuneT = 0;
  function updateFocusDist() {
    if (++tuneT % 30 === 1) tuneForViewport(); // cheap; catches rotation / resize
    const cam = opts.camera();
    cam.getWorldDirection(fwd);
    const fd = fwd.y < -0.02 ? Math.max(cell * 2, (cam.position.y - hubBase.y) / -fwd.y) : 1e6;
    // LOD by on-screen scale (metres per CSS px at the focus, x1000) so phones and desktops switch at the same look
    const vh = labelMat.uniforms.uViewportH.value as number;
    const fov = (cam as THREE.PerspectiveCamera).isPerspectiveCamera ? (cam as THREE.PerspectiveCamera).fov : 34;
    labelMat.uniforms.uFocusDist.value = ((fd * 2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2)) / Math.max(1, vh)) * 1000;
    // display-window art (room thumbnails) loads on the first zoom in to the storefronts
    if ((labelMat.uniforms.uFocusDist.value as number) < MID_FAR * 0.8) stores.wantArt();
    // hub rings + beam fade out as the camera closes in on the hub (no additive blow-out up close)
    const dh = Math.hypot(cam.position.x - hubBase.x, Math.max(0, cam.position.y - hubBase.y - hubH), cam.position.z - hubBase.z);
    const t = Math.min(1, Math.max(0, (dh - cell * 1.5) / (cell * 5)));
    ringMat.uniforms.uNearHub.value = t * t * (3 - 2 * t);
  }
  if (opts.onFrame)
    unsubFrame = opts.onFrame((dt) => {
      updateFocusDist();
      declutter();
      step(dt);
    });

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

  /* ------------------------------------------------------------------ declutter (names + signs never overlap) */
  // Runs only when the camera moved: every visible name / sign gets a screen rect; greedy by priority
  // (hovered > premium > nearer), a rect that overlaps an accepted one, or whose anchor is hidden behind another
  // building, is switched off. No allocations: scratch arrays sized to the block capacity.
  const lastCam = new Float32Array(17);
  let rects = new Float32Array(0);
  let order: number[] = [];
  const rayO = new THREE.Vector3();
  const rayD = new THREE.Vector3();
  const pa = new THREE.Vector3();
  const camRight = new THREE.Vector3();
  let declutterDirty = true;
  /** the declutter's last LOD mode (0 rooftop signs, 1 names, 2 premium names), for labelShown() */
  let lastMode = 1;
  const shownOut = { label: false, sign: false, fascia: false };
  /** the brand last flown to (search): its shopfront stays clear (see the x-ray pass) */
  let spotSlug: string | null = null;
  const sp1 = { x: 0, y: 0 };
  const sp2 = { x: 0, y: 0 };
  const dv = new THREE.Vector3();
  /** allocation-free projection into `out` (false when behind the camera) */
  function projInto(x: number, y: number, z: number, out: { x: number; y: number }, w: number, h: number): boolean {
    dv.set(x, y, z).project(opts.camera());
    if (dv.z > 1 || dv.z < -1) return false;
    out.x = (dv.x * 0.5 + 0.5) * w;
    out.y = (-dv.y * 0.5 + 0.5) * h;
    return true;
  }
  /** does the segment camera -> (px, py, pz) pass through block o's box? */
  function hitsBox(o: Block, px: number, py: number, pz: number): boolean {
    // the real silhouette: the body, then the narrower setback crown on top of it
    if (hitsAabb(o.base.x, o.base.z, o.w / 2, o.d / 2, o.base.y, o.base.y + o.h, px, py, pz)) return true;
    return !!(o.style & 1) && hitsAabb(o.base.x, o.base.z, o.w * 0.31, o.d * 0.31, o.base.y + o.h, o.base.y + topOf(o), px, py, pz);
  }
  function hitsAabb(cx: number, cz: number, hx: number, hz: number, y0: number, y1: number, px: number, py: number, pz: number): boolean {
    rayD.set(px - rayO.x, py - rayO.y, pz - rayO.z);
    const len = rayD.length();
    rayD.divideScalar(len || 1);
    const x0 = cx - hx, x1 = cx + hx;
    const z0 = cz - hz, z1 = cz + hz;
    let tmin = 0, tmax = len - 1;
    for (let ax = 0; ax < 3; ax++) {
      const oo = ax === 0 ? rayO.x : ax === 1 ? rayO.y : rayO.z;
      const dd = ax === 0 ? rayD.x : ax === 1 ? rayD.y : rayD.z;
      const lo = ax === 0 ? x0 : ax === 1 ? y0 : z0;
      const hi = ax === 0 ? x1 : ax === 1 ? y1 : z1;
      if (Math.abs(dd) < 1e-6) {
        if (oo < lo || oo > hi) return false;
      } else {
        let t1 = (lo - oo) / dd, t2 = (hi - oo) / dd;
        if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) return false;
      }
    }
    return true;
  }
  function occluded(b: Block, px: number, py: number, pz: number): boolean {
    rayD.set(px - rayO.x, py - rayO.y, pz - rayO.z);
    const len = rayD.length();
    rayD.divideScalar(len || 1);
    for (let k = 0; k < blocks.length; k++) {
      const o = blocks[k];
      if (o === b || o.build < 0.5 || o.ghostTo > 0.5) continue;
      const x0 = o.base.x - o.w / 2, x1 = o.base.x + o.w / 2;
      const z0 = o.base.z - o.d / 2, z1 = o.base.z + o.d / 2;
      const y0 = o.base.y, y1 = o.base.y + topOf(o);
      // slab test
      let tmin = 0, tmax = len - 2;
      for (let ax = 0; ax < 3; ax++) {
        const oo = ax === 0 ? rayO.x : ax === 1 ? rayO.y : rayO.z;
        const dd = ax === 0 ? rayD.x : ax === 1 ? rayD.y : rayD.z;
        const lo = ax === 0 ? x0 : ax === 1 ? y0 : z0;
        const hi = ax === 0 ? x1 : ax === 1 ? y1 : z1;
        if (Math.abs(dd) < 1e-6) {
          if (oo < lo || oo > hi) { tmin = 1; tmax = 0; break; }
        } else {
          let t1 = (lo - oo) / dd, t2 = (hi - oo) / dd;
          if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
          if (t1 > tmin) tmin = t1;
          if (t2 < tmax) tmax = t2;
          if (tmin > tmax) break;
        }
      }
      if (tmin <= tmax) return true;
    }
    return false;
  }
  function declutter() {
    const cam = opts.camera();
    const m = cam.matrixWorld.elements;
    const vp = opts.viewport?.() ?? { width: window.innerWidth, height: window.innerHeight };
    let same = !declutterDirty && lastCam[16] === vp.width;
    for (let i = 0; i < 16 && same; i++) if (Math.abs(lastCam[i] - m[i]) > 1e-4) same = false;
    if (same) return;
    for (let i = 0; i < 16; i++) lastCam[i] = m[i];
    lastCam[16] = vp.width;
    declutterDirty = false;
    // x-ray: any brand standing between the camera and another brand's roof / body centre turns into a ghost
    rayO.setFromMatrixPosition(cam.matrixWorld);
    let ghostChanged = false;
    const shopGhost = (labelMat.uniforms.uFocusDist.value as number) < FASCIA_GHOST;
    for (let i = 0; i < blocks.length; i++) {
      const o = blocks[i];
      let blocks1 = false;
      for (let j = 0; j < blocks.length && !blocks1; j++) {
        const t = blocks[j];
        if (t === o || t.build < 0.5) continue;
        // the roof and the top band of the face that looks at the camera: when either is hidden behind o, o turns
        // into a shell (a normal street of equal-height blocks never triggers it; a tower in front of a room does)
        // storefronts, zoomed in: for the hovered / searched brand also its FASCIA sign (front face), so pointing at a
        // brand (or flying to it) clears the view onto its shopfront without turning the whole street into shells
        const kN = shopGhost && (t.slug === hoverSlug || t.slug === spotSlug) && rayO.z > t.base.z + t.d / 2 ? 3 : 2;
        for (let k = 0; k < kN && !blocks1; k++) {
          let tx = t.base.x;
          let tz = t.base.z;
          let ty = t.base.y + topOf(t) - 0.5;
          if (k === 2) {
            const kk = cell / 40;
            tz += t.d / 2 + 1.4 * kk;
            ty = t.base.y + 9 * kk + (t.w * 0.9) / 4.87 / 2;
          } else if (k === 1) {
            const dx = rayO.x - tx;
            const dz = rayO.z - tz;
            if (Math.abs(dx) * t.d > Math.abs(dz) * t.w) tx += Math.sign(dx) * (t.w / 2 + 0.3);
            else tz += Math.sign(dz) * (t.d / 2 + 0.3);
            ty = t.base.y + t.h * 0.85;
          }
          if (hitsBox(o, tx, ty, tz)) blocks1 = true;
        }
      }
      // the brand being pointed at / searched never turns into a shell itself
      const to = blocks1 && !focusedSlug && o.slug !== hoverSlug && o.slug !== spotSlug ? 1 : 0;
      if (o.ghostTo !== to) {
        o.ghostTo = to;
        ghostChanged = true;
      }
    }
    if (ghostChanged) kick();
    const mpp = labelMat.uniforms.uFocusDist.value as number;
    const mode = mpp < SIGN_NEAR * 1.02 ? 0 : mpp < MID_FAR ? 1 : 2; // 0 signs, 1 names, 2 premium names
    lastMode = mode;
    const px = labelMat.uniforms.uPx.value as number;
    if (rects.length < blocks.length * 4) rects = new Float32Array(blocks.length * 4 + 64);
    order.length = 0;
    for (let i = 0; i < blocks.length; i++) order.push(i);
    rayO.setFromMatrixPosition(cam.matrixWorld);
    camRight.setFromMatrixColumn(cam.matrixWorld, 0).setY(0).normalize();
    const dist = (b: Block) => (b.base.x - rayO.x) ** 2 + (b.base.z - rayO.z) ** 2;
    order.sort((a, c) => {
      const A = blocks[a], C = blocks[c];
      const ha = A.slug === hoverSlug ? 1 : 0, hc = C.slug === hoverSlug ? 1 : 0;
      return hc - ha || C.gold - A.gold || dist(A) - dist(C);
    });
    let accepted = 0;
    let changed = false;
    for (const i of order) {
      const b = blocks[i];
      let vis = b.ghostTo > 0.5 ? 0 : 1;
      const isHover = b.slug === hoverSlug;
      if (mode === 2 && !b.gold && !isHover) vis = 0;
      let x0 = 0, y0 = 0, x1 = 0, y1 = 0;
      if (vis) {
        if (mode === 0) {
          const cy = b.base.y + topOf(b) + cell * 0.03 + signW(b) * 0.125;
          pa.set(b.base.x, cy, b.base.z);
          const c = projInto(pa.x, pa.y, pa.z, sp1, vp.width, vp.height) ? sp1 : null;
          const e = projInto(pa.x + camRight.x * signW(b) * 0.5, cy, pa.z + camRight.z * signW(b) * 0.5, sp2, vp.width, vp.height) ? sp2 : null;
          if (!c || !e) vis = 0;
          else {
            const hw = Math.abs(e.x - c.x) + 2;
            x0 = c.x - hw; x1 = c.x + hw; y0 = c.y - hw * 0.25; y1 = c.y + hw * 0.25;
          }
        } else {
          pa.set(b.base.x, b.base.y + topOf(b) + signH(b) + cell * 0.08, b.base.z);
          const c = projInto(pa.x, pa.y, pa.z, sp1, vp.width, vp.height) ? sp1 : null;
          if (!c) vis = 0;
          else {
            const w = px * (mode === 2 ? 0.92 : 1);
            const h = w / 8;
            let cx = c.x;
            if (mode === 2) cx += ((b.goldIdx % 2 === 0 ? 1 : -1) * (w * 0.5 - 6));
            x0 = cx - w * 0.42; x1 = cx + w * 0.42; // the spaced caps fill ~84 % of the slot
            y1 = c.y - 4; y0 = y1 - h * 1.1;
          }
        }
        if (vis && !isHover && occluded(b, pa.x, pa.y, pa.z)) vis = 0;
        // never a wall of text: at most a dozen names / signs on screen (fewer on phones)
        if (vis && !isHover && accepted >= (vp.width < 640 ? 5 : 8)) vis = 0;
        if (vis && !isHover)
          for (let k = 0; k < accepted; k++) {
            const o = k * 4;
            if (x0 < rects[o + 2] + 4 && x1 > rects[o] - 4 && y0 < rects[o + 3] + 3 && y1 > rects[o + 1] - 3) {
              vis = 0;
              break;
            }
          }
        if (vis) {
          const o = accepted++ * 4;
          rects[o] = x0; rects[o + 1] = y0; rects[o + 2] = x1; rects[o + 3] = y1;
        }
      }
      if (b.lbl !== vis) {
        b.lbl = vis;
        writeBlock(b);
        changed = true;
      }
    }
    if (changed) flush();
    // sector labels on the ground: lowest priority, never under a brand name / sign
    let dch = false;
    const dl = districts.list;
    if (rects.length < (accepted + dl.length) * 4) {
      const grown = new Float32Array((accepted + dl.length) * 4 + 64);
      grown.set(rects.subarray(0, accepted * 4));
      rects = grown;
    }
    for (let i = 0; i < dl.length; i++) {
      const d = dl[i];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      let ok = true;
      for (let k = 0; k < 4 && ok; k++) {
        if (!projInto(d.x + (k & 1 ? 0.5 : -0.5) * PLATE_W, 0.5, d.z + (k & 2 ? 0.125 : -0.125) * PLATE_W, sp1, vp.width, vp.height)) ok = false;
        else {
          x0 = Math.min(x0, sp1.x); x1 = Math.max(x1, sp1.x); y0 = Math.min(y0, sp1.y); y1 = Math.max(y1, sp1.y);
        }
      }
      let vis = ok ? 1 : 0;
      if (vis)
        for (let k = 0; k < accepted; k++) {
          const o = k * 4;
          if (x0 < rects[o + 2] + 6 && x1 > rects[o] - 6 && y0 < rects[o + 3] + 6 && y1 > rects[o + 1] - 6) {
            vis = 0;
            break;
          }
        }
      if (vis) {
        const o = accepted++ * 4;
        rects[o] = x0; rects[o + 1] = y0; rects[o + 2] = x1; rects[o + 3] = y1;
      }
      if (districts.setVisible(i, vis)) dch = true;
    }
    if (dch) {
      districts.flushVisible();
      requestRender();
    }
  }

  /* ------------------------------------------------------------------ phone tuning */
  const coarse = () => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
  /** narrow screens: name holograms appear later (closer) and a bit larger, so 390 px never shows a wall of labels */
  function tuneForViewport() {
    const vw = opts.viewport?.().width ?? (typeof window !== "undefined" ? window.innerWidth : 1440);
    const phone = vw < 640;
    labelMat.uniforms.uPx.value = phone ? 150 : 180;
    labelMat.uniforms.uViewportH.value = opts.viewport?.().height ?? (typeof window !== "undefined" ? window.innerHeight : 900);
    streams.setViewportH(labelMat.uniforms.uViewportH.value as number);
  }

  /* ------------------------------------------------------------------ picking */
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const box = new THREE.Box3();
  const hit = new THREE.Vector3();
  const v3 = new THREE.Vector3();
  const v3b = new THREE.Vector3();

  function raycast(ray: THREE.Ray, margin = 0): { slug: string; distance: number } | null {
    let best: string | null = null;
    let bestD = Infinity;
    let ghostBest: string | null = null;
    let ghostD = Infinity;
    const lift = LIFT * cell;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.build < 0.05) continue;
      if (b.ghostTo > 0.5) {
        // an x-rayed block in front of another brand only catches the click when nothing is behind it
        const yg = b.base.y + b.hover * lift;
        box.min.set(b.base.x - b.w / 2 - margin, yg, b.base.z - b.d / 2 - margin);
        box.max.set(b.base.x + b.w / 2 + margin, yg + topOf(b) + margin, b.base.z + b.d / 2 + margin);
        if (!box.containsPoint(ray.origin) && ray.intersectBox(box, hit)) {
          const d = hit.distanceTo(ray.origin);
          if (d < ghostD) {
            ghostD = d;
            ghostBest = b.slug;
          }
        }
        continue;
      }
      const y0 = b.base.y + b.hover * lift;
      box.min.set(b.base.x - b.w / 2 - margin, y0, b.base.z - b.d / 2 - margin);
      box.max.set(b.base.x + b.w / 2 + margin, y0 + topOf(b) + margin, b.base.z + b.d / 2 + margin);
      if (!box.containsPoint(ray.origin) && ray.intersectBox(box, hit)) {
        const d = hit.distanceTo(ray.origin);
        if (d < bestD) {
          bestD = d;
          best = b.slug;
        }
      }
    }
    const hh = (ARCH.span * cell) / 2;
    const hd = (ARCH.depth * cell) / 2;
    box.min.set(hubBase.x - hh, hubBase.y, hubBase.z - hd);
    box.max.set(hubBase.x + hh, hubBase.y + hubH, hubBase.z + hd);
    // the hub is translucent glass and only a landmark: a room block behind it still wins the click
    if (!best && !box.containsPoint(ray.origin) && ray.intersectBox(box, hit)) {
      bestD = hit.distanceTo(ray.origin);
      best = HUB_ID;
    }
    if (!best && ghostBest) return { slug: ghostBest, distance: ghostD };
    return best ? { slug: best, distance: bestD } : null;
  }

  function pick(ndcX: number, ndcY: number): string | null {
    ndc.set(ndcX, ndcY);
    raycaster.setFromCamera(ndc, opts.camera());
    if (focusedSlug && panel) {
      // inside a room view only the mainframe hotspot reacts (brighter column under the pointer)
      const on = mfHit() ? 1 : 0;
      mfHover = on === 1;
    }
    const direct = raycast(raycaster.ray);
    if (direct) return direct.slug;
    // touch: forgiving tap targets (a finger near a small block still picks it)
    return coarse() ? raycast(raycaster.ray, cell * 0.22)?.slug ?? null : null;
  }

  function hover(slug: string | null) {
    if (focusedSlug) slug = null; // no hover lift inside a room view
    if (slug === hoverSlug) return;
    if (hoverSlug === HUB_ID) hubHoverTo = 0;
    else if (hoverSlug) {
      const b = bySlug.get(hoverSlug);
      if (b) b.hoverTo = 0;
    }
    hoverSlug = slug;
    if (slug && slug !== spotSlug) spotSlug = null;
    declutterDirty = true;
    if (slug === HUB_ID) hubHoverTo = 1;
    else if (slug) {
      const b = bySlug.get(slug);
      if (b) b.hoverTo = 1;
    }
    opts.onHover?.(slug);
    kick();
  }

  /* ------------------------------------------------------------------ construction + vote growth */
  /** F-1 (living city): opts.ms = build duration, opts.steps = assemble in that many floor steps */
  function construct(slugOrRoom: string | LiveRoom, opts?: { ms?: number; steps?: number }): number {
    let slug: string;
    if (typeof slugOrRoom === "string") slug = slugOrRoom;
    else {
      slug = slugOrRoom.slug;
      if (!bySlug.has(slug)) update([...blocks.map((b) => b.room), slugOrRoom]);
    }
    const b = bySlug.get(slug);
    if (!b) return 0;
    const t = now();
    if (b.buildT0 >= 0) return Math.max(0, b.buildMs - (t - b.buildT0));
    b.buildT0 = t;
    b.buildMs = Math.max(400, opts?.ms ?? BUILD_MS);
    b.buildSteps = Math.max(0, Math.round(opts?.steps ?? 0));
    b.build = 0;
    writeBlock(b);
    flush();
    kick();
    return b.buildMs;
  }

  function grow(slug: string, floors: number) {
    const b = bySlug.get(slug);
    if (!b) return;
    const f = Math.max(1, Math.min(24, Math.round(floors)));
    const up = f > b.floors;
    b.floors = f;
    b.hFrom = b.h;
    b.hTo = heightOf(f, b.spec);
    b.growT0 = now();
    if (up) b.flash = 1;
    kick();
  }

  /* ------------------------------------------------------------------ room view (hologram panel + mainframe) */
  let savedCam: unknown = null;
  let panel: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; t0: number; dir: 1 | -1; ms: number; slug: string } | null = null;
  const panelGeo = new THREE.PlaneGeometry(1, 1);

  function syncFocusUniform() {
    const b = focusedSlug ? bySlug.get(focusedSlug) : null;
    blockMat.uniforms.uFocus.value = b ? b.idx : -1;
    ringMat.uniforms.uGlow.value = focusedSlug ? 0.3 : 1;
    writeHub();
    flush();
  }

  /** neighbours dim while a room view is open; otherwise the filter highlight decides */
  function applyDim(snap = false) {
    for (const b of blocks) {
      b.dimTo = focusedSlug ? (b.slug === focusedSlug ? 0 : 1) : highlightSet && !highlightSet.has(b.slug) ? 1 : 0;
      if (snap && b.buildT0 < 0 && b.dim === 0 && b.hover === 0) b.dim = b.dimTo;
    }
  }

  /** warm the browser cache during the fly-in so the DOM <img> shows the art the moment the frame opens */
  const preloaded = new Set<string>();
  function preloadArt(room: LiveRoom) {
    if (typeof Image === "undefined" || !room.artUrl || preloaded.has(room.artUrl)) return;
    preloaded.add(room.artUrl);
    const img = new Image();
    img.decoding = "async";
    img.src = room.artUrl;
  }
  let mfHover = false;

  /** CSS px rect of the open hologram (+ reveal 0..1 and what to draw in it) for the DOM art layer */
  function roomPanel() {
    if (!panel || !focusedSlug) return null;
    const b = bySlug.get(panel.slug);
    if (!b) return null;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let k = 0; k < 4; k++) {
      v3b.set(k & 1 ? 0.5 : -0.5, k & 2 ? 0.5 : -0.5, 0);
      panel.mesh.localToWorld(v3b);
      const p = project(v3b.x, v3b.y, v3b.z);
      if (!p) return null;
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
    const mf = b.room.mainframe ?? { x: 330, y: 300, w: 80, h: 80 };
    return {
      rect: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 },
      reveal: panel.mat.uniforms.uReveal.value as number,
      closing: panel.dir < 0,
      artUrl: b.room.artUrl,
      name: b.room.profile.name,
      mainframe: { x: mf.x, y: mf.y, w: mf.w, h: mf.h },
      mainframeHover: mfHover,
    };
  }

  function stepPanel(t: number): boolean {
    if (!panel) return false;
    const u = clamp01((t - panel.t0) / panel.ms);
    panel.mat.uniforms.uReveal.value = panel.dir > 0 ? expoOut(u) : 1 - u * u;
    if (u >= 1 && panel.dir < 0) {
      root.remove(panel.mesh);
      panel.mat.dispose();
      panel = null;
      return true;
    }
    return u < 1;
  }

  /** visible world height at distance d in front of the camera */
  function viewHeightAt(cam: THREE.Camera, d: number): number {
    if ((cam as THREE.PerspectiveCamera).isPerspectiveCamera) {
      const pc = cam as THREE.PerspectiveCamera;
      return 2 * d * Math.tan(THREE.MathUtils.degToRad(pc.fov) / 2) / (pc.zoom || 1);
    }
    const oc = cam as THREE.OrthographicCamera;
    return (oc.top - oc.bottom) / (oc.zoom || 1);
  }

  /**
   * The hologram stands in front of the block, square to the camera, ~50 % of the viewport height; the
   * mainframe pillar stands in front of it, under the art's mainframe (room.mainframe on the 512 canvas).
   */
  function placeRoomView(b: Block) {
    if (!panel) return;
    const cam = opts.camera();
    cam.updateMatrixWorld();
    const center = v3b.set(b.base.x, b.base.y + Math.max(b.h * 0.5, cell * 0.45), b.base.z);
    const toCam = v3.copy(cam.position).sub(center);
    const dist0 = toCam.length();
    toCam.normalize();
    // pull the panel towards the camera, clear of the block's front face
    const pull = Math.max(b.w, b.d) * 0.85;
    panel.mesh.position.copy(center).addScaledVector(toCam, pull);
    const size = viewHeightAt(cam, Math.max(1, dist0 - pull)) * 0.52;
    panel.mesh.scale.set(size, size, 1);
    panel.mesh.quaternion.copy(cam.quaternion);
    panel.mesh.updateMatrixWorld();
    // the MAINFRAME hotspot lives on the hologram: the art's own mainframe box (512 canvas, y down)
    const mf = b.room.mainframe ?? { x: 330, y: 300, w: 80, h: 80 };
    const pad = 6;
    panel.mat.uniforms.uMf.value.set((mf.x - pad) / 512, 1 - (mf.y + mf.h + pad) / 512, (mf.x + mf.w + pad) / 512, 1 - (mf.y - pad) / 512);
  }

  async function focus(slug: string | null): Promise<void> {
    if (slug === HUB_ID) slug = null;
    if (slug === focusedSlug) return;
    const cam3 = opts.camera3;
    if (!slug) {
      if (!focusedSlug) return;
      const leaving = focusedSlug;
      focusedSlug = null;
      applyDim();
      syncFocusUniform();
      pillar.to = 0;
      if (panel && panel.slug === leaving) {
        panel.dir = -1;
        panel.t0 = now();
        panel.ms = 380;
      }
      for (const b of blocks) writeBlock(b);
      flush();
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
    if (panel) {
      root.remove(panel.mesh);
      panel.mat.dispose();
      panel = null;
    }
    pillar.to = 0;
    pillar.on = 0;
    writePillar();
    focusedSlug = slug;
    applyDim();
    syncFocusUniform();
    for (const x of blocks) writeBlock(x);
    flush();
    cam3?.setInputLocked?.(true);
    kick();
    // start loading the art during the flight
    const mat = new THREE.ShaderMaterial({
      vertexShader: PANEL_VERT,
      fragmentShader: PANEL_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: time,
        uReveal: { value: 0 },
        uGain: gain,
        uBlue: { value: COLORS.active },
        uIce: { value: COLORS.outline },
        uMf: { value: new THREE.Vector4(0.6, 0.2, 0.8, 0.4) },
      },
    });
    mat.depthTest = false;
    preloadArt(b.room);
    stores.wantArt();
    const center = { x: b.base.x, y: b.base.y + Math.max(b.h * 0.5, cell * 0.45), z: b.base.z };
    if (cam3) await cam3.flyTo(center, { distance: cell * 3.1, tilt: 0.7, ms: 1150 });
    if (focusedSlug !== slug) {
      mat.dispose();
      return; // closed or switched during the flight
    }
    const mesh = new THREE.Mesh(panelGeo, mat);
    mesh.name = "holo-blocks:room-panel";
    mesh.renderOrder = 4;
    mesh.frustumCulled = false;
    root.add(mesh);
    panel = { mesh, mat, t0: now(), dir: 1, ms: 900, slug };
    placeRoomView(b);
    opts.onRoomView?.(slug);
    kick();
  }

  /** the mainframe box on the open hologram, in panel-local units (-0.5..0.5), or null */
  function mfLocal(): THREE.Vector4 | null {
    if (!focusedSlug || !panel || panel.dir < 0 || panel.mat.uniforms.uReveal.value < 0.5) return null;
    return panel.mat.uniforms.uMf.value as THREE.Vector4;
  }

  const panelHits: THREE.Intersection[] = [];
  /** raycaster (already set) hits the mainframe box or its light column on the hologram */
  function mfHit(): boolean {
    const m = mfLocal();
    if (!m || !panel) return false;
    panelHits.length = 0;
    raycaster.intersectObject(panel.mesh, false, panelHits);
    const uv = panelHits[0]?.uv;
    if (!uv) return false;
    const grow = 0.04; // generous hotspot
    return uv.x >= m.x - grow && uv.x <= m.z + grow && uv.y >= m.y - grow && uv.y <= 1;
  }

  function click(ndcX: number, ndcY: number): boolean {
    if (!focusedSlug) return false;
    ndc.set(ndcX, ndcY);
    raycaster.setFromCamera(ndc, opts.camera());
    if (!mfHit()) return false;
    opts.onOpenProfile?.(focusedSlug);
    return true;
  }

  /* ------------------------------------------------------------------ queries */
  function project(x: number, y: number, z: number): { x: number; y: number } | null {
    const vp = opts.viewport?.() ?? (typeof window !== "undefined" ? { width: window.innerWidth, height: window.innerHeight } : null);
    if (!vp) return null;
    v3.set(x, y, z).project(opts.camera());
    if (v3.z > 1 || v3.z < -1) return null;
    return { x: (v3.x * 0.5 + 0.5) * vp.width, y: (-v3.y * 0.5 + 0.5) * vp.height };
  }

  /** CSS-px rect of the MAINFRAME hotspot on the hologram (the art's mainframe box) for the host's DOM button */
  function mainframeAnchor(): { x: number; y: number; width: number; height: number } | null {
    const m = mfLocal();
    if (!m || !panel) return null;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let k = 0; k < 4; k++) {
      v3b.set((k & 1 ? m.z : m.x) - 0.5, (k & 2 ? m.w : m.y) - 0.5, 0);
      panel.mesh.localToWorld(v3b);
      const p = project(v3b.x, v3b.y, v3b.z);
      if (!p) return null;
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
    const width = Math.max(44, x1 - x0);
    const height = Math.max(44, y1 - y0);
    return { x: (x0 + x1) / 2 - width / 2, y: (y0 + y1) / 2 - height / 2, width, height };
  }

  function info(slug: string): BlockInfo | null {
    if (slug === HUB_ID) {
      return {
        slug, name: "Tribe Center", category: "Vibe Tribe hub", floors: 1, netVotes: 0, gold: false,
        base: { ...hubBase }, top: { x: hubBase.x, y: hubBase.y + hubH + hubHover * LIFT * cell * 0.5, z: hubBase.z },
        w: ARCH.span * cell, d: ARCH.depth * cell, h: hubH,
      };
    }
    const b = bySlug.get(slug);
    if (!b) return null;
    return {
      slug, name: b.room.profile.name, category: b.room.profile.category, floors: b.floors, netVotes: b.room.netVotes,
      gold: b.gold > 0.5, base: { ...b.base }, top: { x: b.base.x, y: b.base.y + topOf(b) + b.hover * LIFT * cell, z: b.base.z },
      w: b.w, d: b.d, h: b.h,
    };
  }

  /** CSS px screen box of a building (8 corners projected), or null when any corner is behind the camera */
  function screenBox(slug: string): { x: number; y: number; width: number; height: number } | null {
    const i = info(slug);
    if (!i) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < 8; k++) {
      const p = project(i.base.x + (k & 1 ? 0.5 : -0.5) * i.w, k & 4 ? i.top.y : i.base.y, i.base.z + (k & 2 ? 0.5 : -0.5) * i.d);
      if (!p) return null;
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }

  function labelAnchor(slug: string) {
    const i = info(slug);
    return i ? project(i.top.x, i.top.y, i.top.z) : null;
  }

  /* ------------------------------------------------------------------ C-2: premium order, rooftop signs, framing */
  function indexGold() {
    let k = 0;
    for (const b of [...blocks].sort((a, c) => a.base.x - c.base.x || a.base.z - c.base.z)) b.goldIdx = b.gold ? k++ : 0;
  }
  let signKey = "";
  let logoTimer = 0;
  const logos = new Map<string, HTMLImageElement | null>();
  // the sign atlas (big canvas + upload) is only needed when zoomed in: never on the first frame's critical path
  let signsReady = false;
  if (typeof window !== "undefined") {
    const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const go = () => {
      signsReady = true;
      stores.warm();
      drawSigns();
      requestRender();
    };
    if (ric) ric(go, { timeout: 1500 });
    else setTimeout(go, 400);
  }
  function drawSigns() {
    if (!signCanvas || !signTex || !signsReady) return;
    const key = cap + "|" + blocks.map((b) => `${b.idx}:${b.room.profile.name}:${b.gold}:${logos.get(b.slug) ? 1 : 0}`).join(",");
    if (key === signKey) return;
    signKey = key;
    const grid = signGrid(cap);
    signMat.uniforms.uRows.value = grid.rows;
    signMat.uniforms.uCols.value = grid.cols;
    stores.setSignAtlas(grid.cols, grid.rows, true);
    const pw = signCanvas.width, ph = signCanvas.height;
    drawSignAtlas(
      signCanvas,
      grid,
      blocks.map((b) => ({ slot: b.idx, name: b.room.profile.building?.signText || b.room.profile.name, gold: b.gold > 0.5, logo: logos.get(b.slug) ?? null, brand: b.room.profile.brand?.primary ?? null })),
    );
    // a resized canvas needs a fresh GPU texture (immutable storage); the storefront fascias sample it from frame 1
    if (signCanvas.width !== pw || signCanvas.height !== ph) signTex.dispose();
    signTex.needsUpdate = true;
    // logos load async (data URIs): redraw once they are decoded
    for (const b of blocks) {
      const src = b.room.profile.brand?.logo;
      if (!src || logos.has(b.slug) || typeof Image === "undefined") continue;
      logos.set(b.slug, null);
      const img = new Image();
      img.onload = () => {
        logos.set(b.slug, img);
        // many logos decode at once: one atlas redraw + upload for the whole batch
        if (!logoTimer)
          logoTimer = setTimeout(() => {
            logoTimer = 0;
            drawSigns();
            requestRender();
          }, 250) as unknown as number;
      };
      img.src = src;
    }
  }
  function frameSlugs(slugs: string[]) {
    const cam3 = opts.camera3;
    if (!cam3) return;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const s of slugs) {
      const b = bySlug.get(s);
      if (!b) continue;
      x0 = Math.min(x0, b.base.x);
      x1 = Math.max(x1, b.base.x);
      z0 = Math.min(z0, b.base.z);
      z1 = Math.max(z1, b.base.z);
    }
    if (!isFinite(x0)) return;
    // a whole category: include its district plate so the flight lands on the neighbourhood
    const key = [...slugs].sort().join(",");
    const dist = districts.list.find((d) => [...d.slugs].sort().join(",") === key);
    if (dist) {
      x0 = Math.min(x0, dist.x);
      x1 = Math.max(x1, dist.x);
      z0 = Math.min(z0, dist.z);
      z1 = Math.max(z1, dist.z);
    }
    const span = Math.max(x1 - x0, z1 - z0);
    void cam3.flyTo({ x: (x0 + x1) / 2, y: 0, z: (z0 + z1) / 2 }, { distance: Math.max(cell * 8, span * 2.6 + cell * 5), ms: 1100 });
  }

  /* ------------------------------------------------------------------ init */
  alloc(Math.max(16, opts.rooms.length + FIRST + 16));
  update(opts.rooms);
  tuneForViewport();

  const handle: BlocksHandle & { step: typeof step } = {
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
    screenBox,
    room: (slug) => bySlug.get(slug)?.room ?? null,
    mainframeAnchor,
    roomPanel,
    info,
    all: () => blocks.map((b) => info(b.slug)!),
    setSponsored(slugs) {
      sponsored = new Set(slugs);
      for (const b of blocks) {
        b.gold = sponsored.has(b.slug) ? 1 : 0;
        Object.assign(b, styleFor(b.slug, b.gold));
        const c = posOf(b.room, b.d);
        b.base = { x: c.x, y: groundY(c.x, c.z), z: c.z };
        restyle(b);
      }
      drawLabels();
      writeAll();
      requestRender();
    },
    setTier(t) {
      tier = t;
      gain.value = gainFor(t);
      blockMat.uniforms.uDetail.value = t >= 2 ? 1 : 0;
      stores.setTier(t);
      ringMesh.visible = t >= 1;
      requestRender();
    },
    highlight(slugs) {
      const before = highlightSet ? [...highlightSet].sort().join(",") : "";
      highlightSet = slugs ? new Set(slugs) : null;
      applyDim();
      kick();
      // C-2: a district / filter narrows the map -> fly to frame what stays lit
      const after = highlightSet ? [...highlightSet].sort().join(",") : "";
      if (after && after !== before && !focusedSlug) frameSlugs([...highlightSet!]);
    },
    setRoomCut(slug, cut) {
      const prev = cutSlug;
      cutSlug = slug;
      cutAmt = slug ? clamp01(cut) : 0;
      const b = slug ? bySlug.get(slug) : null;
      blockMat.uniforms.uCutIdx.value = b && cutAmt > 0 ? b.idx : -1;
      if (b) {
        const total = topOf(b) + b.hover * LIFT * cell;
        blockMat.uniforms.uCutY.value = cutAmt >= 1 ? b.base.y - 1 : b.base.y + (1 - cutAmt) * total;
        writeBlock(b);
      } else blockMat.uniforms.uCutY.value = 1e6;
      const pb = prev && prev !== slug ? bySlug.get(prev) : null;
      if (pb) writeBlock(pb);
      flush();
      requestRender();
    },
    setStreams(list) {
      const next = new Map<string, StreamKind>();
      for (const it of list) if (it.kind === "launch" || !next.has(it.slug)) next.set(it.slug, it.kind);
      const key = (m: Map<string, StreamKind>) => [...m].map(([k, v]) => k + v).sort().join();
      if (key(next) === key(streamOf)) return;
      streamOf = next;
      for (const b of blocks) writeBlock(b);
      flush();
      requestRender();
    },
    labelShown(slug) {
      // what the declutter actually shows for this brand right now (a hidden name / sign is no obstacle for others)
      const b = bySlug.get(slug);
      shownOut.label = shownOut.sign = shownOut.fascia = false;
      if (!b || focusedSlug || b.build < 0.99) return shownOut;
      // the storefront's fascia sign: seen from the front and not hidden behind another (solid) building
      {
        const cam = opts.camera();
        rayO.setFromMatrixPosition(cam.matrixWorld);
        if (b.ghostTo < 0.5 && rayO.z > b.base.z + b.d / 2) {
          const kk = cell / 40;
          const fy = b.base.y + 9 * kk + (b.w * 0.9) / 4.87 / 2;
          const fz = b.base.z + b.d / 2 + 1.4 * kk;
          shownOut.fascia = !occluded(b, b.base.x - b.w * 0.3, fy, fz) || !occluded(b, b.base.x + b.w * 0.3, fy, fz);
        }
      }
      if (b.lbl < 0.5 || b.dim > 0.5) return shownOut;
      if (lastMode === 0) {
        // the rooftop sign only shows from behind / the side (the fascia carries the name to the front)
        const cam = opts.camera();
        const dx = cam.position.x - b.base.x, dz = cam.position.z - b.base.z;
        shownOut.sign = dz / (Math.hypot(dx, dz) || 1) < 0.05;
      } else shownOut.label = lastMode === 1 || b.gold > 0.5 || b.slug === hoverSlug;
      return shownOut;
    },
    flyToBrand(slug) {
      const b = bySlug.get(slug);
      if (!b || !opts.camera3) return Promise.resolve();
      spotSlug = slug;
      declutterDirty = true;
      return opts.camera3.flyTo({ x: b.base.x, y: b.base.y, z: b.base.z }, { distance: cell * 9, ms: 1200 });
    },
    step,
    dispose() {
      unsubFrame?.();
      if (raf) cancelAnimationFrame(raf);
      if (animating) opts.setAnimating?.(false);
      animating = false;
      layerRoot.remove(root);
      for (const m of [partMesh, poolMesh, labelMesh]) {
        if (!m) continue;
        m.geometry.dispose();
        m.dispose();
      }
      boxGeo.dispose();
      poolGeo.dispose();
      labelGeo.dispose();
      signGeo.dispose();
      districts.dispose();
      streams.dispose();
      signMat.dispose();
      stores.dispose();
      signTex?.dispose();
      signMesh?.geometry.dispose();
      signMesh?.dispose();
      panelGeo.dispose();
      blockMat.dispose();
      poolMat.dispose();
      labelMat.dispose();
      labelTex?.dispose();
      ringMesh.geometry.dispose();
      ringMat.dispose();
      panel?.mat.dispose();
    },
  };
  handle.setTier(tier);
  return handle;
}

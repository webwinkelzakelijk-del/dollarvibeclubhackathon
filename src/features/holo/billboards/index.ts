/**
 * C-5 — BILLBOARDS + REFLECTIVE STREETS for the HOLO city.
 *
 *   import { mountBillboards } from "@/features/holo/billboards";
 *   const bb = mountBillboards(map.layer("billboards"), { rooms, tier, map, blocks });
 *   canvas click (no drag): if (bb.click(ndcX, ndcY)) return;   // before blocks.pick
 *   pointer move: canvas.style.cursor = bb.pick(ndcX, ndcY) ? "pointer" : "";
 *   bb.update(rooms) next to blocks.update; bb.setTier(t) next to blocks.setTier; bb.dispose() on unmount.
 *
 * Draw calls: frames 1 + screens 1 (all tiers); tier 2 + 2 mirrored copies (fake reflection); tier 3+ the wet-street
 * plane 1 + its mirror pass (screens, frames, brand buildings) 3 = 6. Content: ONE canvas atlas (./atlas), cards
 * cycle on the GPU from the map's time uniform; countdown digits are drawn by the shader; zero per-frame allocations.
 * Data: rooms (brand, metric, newest neighbour), /api/launches/sponsors (ads), /api/launches (countdowns).
 */
import * as THREE from "three";
import type { LiveRoom } from "@/lib/rooms";
import type { LaunchDTO } from "@/features/launches/types";
import type { SponsorSlotDTO, SponsorsPayload } from "@/features/launches/sponsor-types";
import { ATLAS, ID_CARDS, ID_TAGS, MAX_CARDS, TAGS, drawAtlas, type CardAction, type CardSpec, type TagName } from "./atlas";
import { planSlots, type DistrictLike, type Slot } from "./layout";
import { brandLayout, buildingBox } from "@/features/holo/blocks/layout";
import { ARCH, archetypeOf } from "@/features/holo/blocks/storefront/archetypes";

/** storefront archetypes with an LED facade screen (the brand card hangs there) */
const hasScreen = (r: LiveRoom | undefined) => !!r && (archetypeOf(r) === ARCH.CREATOR || archetypeOf(r) === ARCH.ARCADE);
import { FRAME_FRAG, FRAME_VERT, HOLO_COMMON_FALLBACK, SCREEN_FRAG, SCREEN_VERT } from "./shaders";
import { createReflection, type Reflection } from "./reflection";
import type { ChartsDTO } from "@/features/discover/types";

export type Tier = 0 | 1 | 2 | 3 | 4;
type P3 = { x: number; y: number; z: number };

/** the parts of the map (HoloMap / HoloMapExtra) we use */
export type BillboardsMap = {
  renderer: THREE.WebGLRenderer;
  camera: () => THREE.Camera;
  requestRender: () => void;
  onFrame: (cb: (dt: number, t: number) => void) => () => void;
  timeUniform: { value: number };
  shared?: unknown;
  holoCommonGlsl?: string;
  district?: unknown;
  /** C-2's ground reflection hook (wet streets inside the terrain shader) */
  setGroundReflection?: (tex: THREE.Texture | null, matrix: THREE.Matrix4 | null, strength: number) => void;
  terrain?: THREE.Mesh;
  camera3?: { flyTo: (target: P3, opts?: { distance?: number; tilt?: number; ms?: number }) => Promise<void> };
};
/** the parts of the blocks handle we use */
export type BillboardsBlocks = {
  info: (slug: string) => { base: P3; w: number; d: number; h: number } | null;
  flyToBrand?: (slug: string) => Promise<void>;
  focus?: (slug: string | null) => Promise<void>;
  readonly focused: string | null;
  raycast?: (ray: THREE.Ray) => { slug: string; distance: number } | null;
};

export type BillboardsOptions = {
  rooms: LiveRoom[];
  tier: Tier;
  map: BillboardsMap;
  blocks?: BillboardsBlocks | null;
  reducedMotion?: boolean;
  /** brand billboard clicked (default: blocks.flyToBrand) */
  onBrand?: (slug: string) => void;
  /** sponsor store / "Advertise here" (/pricing); default: same tab for site paths, new tab for external links */
  onOpenUrl?: (url: string) => void;
  /** skip the network (dev harness / tests) */
  sponsors?: SponsorsPayload | null;
  launches?: LaunchDTO[] | null;
};

export type BillboardHit = { slot: number; kind: Slot["kind"]; action: CardAction; distance: number };

export type BillboardsHandle = {
  update: (rooms: LiveRoom[]) => void;
  /** NDC -> the billboard under the pointer (null if none or a building is in front) */
  pick: (ndcX: number, ndcY: number) => BillboardHit | null;
  /** hover feedback (brighter frame); pass pick()'s result or null */
  hover: (hit: BillboardHit | null) => void;
  /** NDC click: runs the action of the card on screen; true = handled (a brand's facade screen returns false: the
   *  host's block pick then enters that building, as if the facade itself was clicked) */
  click: (ndcX: number, ndcY: number) => boolean;
  setTier: (t: Tier) => void;
  /** F-1 screen takeover: every landmark, banner and pole screen shows "NEW NEIGHBOR MOVED IN: NAME" for `ms` */
  takeover?: (slug: string, ms?: number) => void;
  /** slots as placed (dev / e2e) */
  slots: () => readonly Slot[];
  stats: () => { instances: number; cards: number; reflection: boolean; mirror: boolean };
  /** F-2 seasons: a greeting card shown first on the landmark + info screens and on the plaza banners (null = none) */
  setGreeting?: (g: { title: string; line1: string; line2: string; banner: string } | null) => void;
  dispose: () => void;
};

const COL = {
  outline: new THREE.Color(0xf4f1e9),
  signs: new THREE.Color(0xf2c06b),
  active: new THREE.Color(0x72c6bd),
  shadows: new THREE.Color(0x566675),
};
const MAX_SLOTS = 96;
/** wet-street mirror resolution per axis (1/4 of the pixels) */
const REFLECT_SCALE = 0.5;

const frac = (x: number) => x - Math.floor(x);

/* ------------------------------------------------------------------ geometry */

type FrameBuf = { unit: number[]; cham: number[]; line: number[]; kind: number[]; uv: number[]; idx: number[] };
type Pt = [number, number, number, number]; // unit x, unit y, cham x, cham y

function frameGeometry(): THREE.InstancedBufferGeometry {
  const b: FrameBuf = { unit: [], cham: [], line: [], kind: [], uv: [], idx: [] };
  const vert = (p: Pt, line: [number, number, number, number], kind: number, uv: [number, number]) => {
    b.unit.push(p[0], p[1]);
    b.cham.push(p[2], p[3]);
    b.line.push(...line);
    b.kind.push(kind);
    b.uv.push(...uv);
    return b.kind.length - 1;
  };
  const line = (A: Pt, B: Pt, kind: number) => {
    let dx = (B[0] - A[0]) * 1000 + (B[2] - A[2]);
    let dy = (B[1] - A[1]) * 1000 + (B[3] - A[3]);
    const l = Math.hypot(dx, dy) || 1;
    dx /= l;
    dy /= l;
    const a = vert(A, [dx, dy, -1, -1], kind, [0, 0]);
    vert(A, [dx, dy, 1, -1], kind, [0, 0]);
    vert(B, [dx, dy, -1, 1], kind, [0, 1]);
    vert(B, [dx, dy, 1, 1], kind, [0, 1]);
    b.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  };
  const quad = (lo: Pt, hi: Pt, kind: number) => {
    const a = vert([lo[0], lo[1], lo[2], lo[3]], [0, 0, 0, 0], kind, [0, 0]);
    vert([hi[0], lo[1], hi[2], lo[3]], [0, 0, 0, 0], kind, [1, 0]);
    vert([lo[0], hi[1], lo[2], hi[3]], [0, 0, 0, 0], kind, [0, 1]);
    vert([hi[0], hi[1], hi[2], hi[3]], [0, 0, 0, 0], kind, [1, 1]);
    b.idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  };
  // chamfered outline (top-left and bottom-right corners cut)
  const P: Pt[] = [
    [-0.5, 0.5, 1, 0],
    [0.5, 0.5, 0, 0],
    [0.5, -0.5, 0, 1],
    [0.5, -0.5, -1, 0],
    [-0.5, -0.5, 0, 0],
    [-0.5, 0.5, 0, -1],
  ];
  for (let i = 0; i < P.length; i++) line(P[i], P[(i + 1) % P.length], 0);
  // tick marks under the bottom-left
  for (let i = 0; i < 9; i++) {
    const u = -0.5 + 0.02 + i * 0.022;
    line([u, -0.5, 0, -0.35], [u, -0.5, 0, i % 4 === 0 ? -0.95 : -0.7], 1);
  }
  // accent brackets outside the two uncut corners
  line([0.5, 0.5, -1.6, 0.45], [0.5, 0.5, 0.45, 0.45], 2);
  line([0.5, 0.5, 0.45, 0.45], [0.5, 0.5, 0.45, -1.6], 2);
  line([-0.5, -0.5, 1.6, -0.45], [-0.5, -0.5, -0.45, -0.45], 2);
  line([-0.5, -0.5, -0.45, -0.45], [-0.5, -0.5, -0.45, 1.6], 2);
  // tag plate (4:1) above the top edge, after the chamfer
  quad([-0.5, 0.5, 1.2, 0.3], [-0.5, 0.5, 1.2 + 3.6, 0.3 + 0.9], 3);
  // mono label (8:1) under the bottom-right
  quad([0.5, -0.5, -6.4, -0.35 - 0.8], [0.5, -0.5, 0, -0.35], 4);
  // two poles down to the ground (collapsed for screens on a facade)
  line([-0.3, -0.5, 0, 0], [-0.3, -0.5, 0, 0], 5);
  line([0.3, -0.5, 0, 0], [0.3, -0.5, 0, 0], 5);
  // pole lines: the bottom end carries uv.y = 1 (snapped to the ground in the shader); give them a vertical tangent
  const nV = b.kind.length;
  for (let v = nV - 8; v < nV; v++) {
    b.line[v * 4] = 0;
    b.line[v * 4 + 1] = -1;
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(b.kind.length * 3), 3));
  g.setAttribute("aUnit", new THREE.Float32BufferAttribute(b.unit, 2));
  g.setAttribute("aCham", new THREE.Float32BufferAttribute(b.cham, 2));
  g.setAttribute("aLine", new THREE.Float32BufferAttribute(b.line, 4));
  g.setAttribute("aKind", new THREE.Float32BufferAttribute(b.kind, 1));
  g.setAttribute("aUV", new THREE.Float32BufferAttribute(b.uv, 2));
  g.setIndex(b.idx);
  return g;
}

function screenGeometry(): THREE.InstancedBufferGeometry {
  const p = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", p.getAttribute("position"));
  g.setIndex(p.getIndex());
  return g;
}

/* ------------------------------------------------------------------ content */

type SlotPlan = { cards: { key: string; spec: CardSpec; action: CardAction }[]; tag: TagName; accent: THREE.Color; period: number; countdownAt: number | null };

function brandColor(r: LiveRoom | undefined): THREE.Color {
  const c = r?.profile.brand?.primary;
  if (!c || !/^#[0-9a-f]{6}$/i.test(c)) return COL.active.clone();
  const col = new THREE.Color(c);
  const hsl = { h: 0, s: 0, l: 0 };
  col.getHSL(hsl);
  // brand accents stay readable on the dark canvas and never blow out
  col.setHSL(hsl.h, Math.min(0.85, hsl.s), Math.min(0.62, Math.max(0.42, hsl.l)));
  return col;
}

function launchFor(launches: LaunchDTO[], slug: string, nowMs: number): LaunchDTO | null {
  let best: LaunchDTO | null = null;
  for (const l of launches) {
    if (l.roomSlug !== slug || l.cancelled) continue;
    if (Date.parse(l.startsAt) + l.durationMinutes * 60_000 < nowMs) continue;
    if (!best || Date.parse(l.startsAt) < Date.parse(best.startsAt)) best = l;
  }
  return best;
}

/* ------------------------------------------------------------------ mount */

export function mountBillboards(layerRoot: THREE.Object3D, opts: BillboardsOptions): BillboardsHandle {
  const map = opts.map;
  const blocks = opts.blocks ?? null;
  const root = new THREE.Group();
  root.name = "holo-billboards";
  layerRoot.add(root);
  let tier: Tier = opts.tier;
  let rooms = opts.rooms;
  let sponsors: SponsorSlotDTO[] = opts.sponsors?.billboard ?? [];
  let launches: LaunchDTO[] = opts.launches ?? [];
  const reduced = !!opts.reducedMotion;
  const shared = (map.shared ?? null) as Record<string, THREE.IUniform> | null;
  const common = shared && map.holoCommonGlsl ? map.holoCommonGlsl : HOLO_COMMON_FALLBACK;
  const district = (map.district ?? null) as DistrictLike | null;
  const half = 2400;

  // ---------- atlas + card table ----------
  const canvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  const atlasTex = canvas ? new THREE.CanvasTexture(canvas) : new THREE.Texture();
  atlasTex.colorSpace = THREE.SRGBColorSpace;
  atlasTex.flipY = false;
  atlasTex.anisotropy = 8;
  atlasTex.generateMipmaps = true;
  atlasTex.minFilter = THREE.LinearMipmapLinearFilter;
  const tableData = new Float32Array(MAX_CARDS * 2 * 4);
  const tableTex = new THREE.DataTexture(tableData, MAX_CARDS, 2, THREE.RGBAFormat, THREE.FloatType);
  tableTex.minFilter = tableTex.magFilter = THREE.NearestFilter;
  tableTex.needsUpdate = true;
  const logos = new Map<string, HTMLImageElement>();

  // ---------- uniforms + materials ----------
  const local = {
    uHover: { value: -1 },
    uHide: { value: -1 },
    uShow: { value: 1 },
    uAtlas: { value: atlasTex as THREE.Texture },
    uTable: { value: tableTex },
    uGain: { value: 1 },
    uCap: { value: 0.8 },
    uMotion: { value: reduced ? 0 : 1 },
    uMirrorK: { value: 0.32 },
    uCream: { value: COL.outline.clone() },
    uShadows: { value: COL.shadows.clone() },
  };
  const commonU: Record<string, THREE.IUniform> = shared ?? { uTime: map.timeUniform, uWorldR: { value: half } };
  const mkMat = (vert: string, frag: string, mirror: boolean, frame: boolean) =>
    new THREE.ShaderMaterial({
      uniforms: { ...commonU, ...local },
      vertexShader: vert.replace("#HOLO_COMMON", common),
      fragmentShader: frag.replace("#HOLO_COMMON", common),
      defines: mirror ? { MIRROR: 1 } : {},
      side: THREE.DoubleSide,
      transparent: frame || mirror,
      blending: frame || mirror ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: !(frame || mirror),
    });
  const screenMat = mkMat(SCREEN_VERT, SCREEN_FRAG, false, false);
  const frameMat = mkMat(FRAME_VERT, FRAME_FRAG, false, true);
  const screenMirMat = mkMat(SCREEN_VERT, SCREEN_FRAG, true, false);
  const frameMirMat = mkMat(FRAME_VERT, FRAME_FRAG, true, true);

  // ---------- instance attributes (shared by all four draws) ----------
  const iPos = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SLOTS * 4), 4);
  const iSize = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SLOTS * 4), 4);
  const iCards = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SLOTS * 4), 4);
  const iMeta = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SLOTS * 4), 4);
  const iColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SLOTS * 4), 4);
  const iMisc = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SLOTS * 4), 4);
  const inst = { iPos, iSize, iCards, iMeta, iColor, iMisc };
  const withInst = (g: THREE.InstancedBufferGeometry) => {
    for (const [k, a] of Object.entries(inst)) g.setAttribute(k, a);
    g.instanceCount = 0;
    return g;
  };
  const screenGeo = withInst(screenGeometry());
  const frameGeo = withInst(frameGeometry());
  const mk = (g: THREE.BufferGeometry, m: THREE.Material, name: string, order: number) => {
    const o = new THREE.Mesh(g, m);
    o.name = name;
    o.frustumCulled = false;
    o.renderOrder = order;
    o.userData.collide = false;
    root.add(o);
    return o;
  };
  mk(screenGeo, screenMat, "holo-billboards:screens", 3);
  mk(frameGeo, frameMat, "holo-billboards:frames", 4);
  const screensMir = mk(screenGeo, screenMirMat, "holo-billboards:screens-mirror", 1);
  const framesMir = mk(frameGeo, frameMirMat, "holo-billboards:frames-mirror", 1);

  // ---------- reflection (tier 3+) ----------
  let refl: Reflection | null = null;
  const applyTier = () => {
    const mirror = tier === 2 && !reduced;
    screensMir.visible = framesMir.visible = mirror;
    const wantRefl = tier >= 3;
    if (wantRefl && !refl) {
      const ground = map.setGroundReflection && map.terrain ? { setGroundReflection: map.setGroundReflection, terrain: map.terrain } : null;
      refl = createReflection(map.renderer, common, shared, half, ground);
      root.add(refl.mesh);
    }
    refl?.setEnabled(wantRefl, REFLECT_SCALE);
    // lower tiers have no bloom: screens may be a touch brighter there
    local.uGain.value = tier >= 2 ? 0.86 : 1.0;
    local.uCap.value = tier >= 2 ? 0.78 : 0.86;
    map.requestRender();
  };

  // ---------- layout + content ----------
  let slots: Slot[] = [];
  let plans: SlotPlan[] = [];
  const actions: CardAction[][] = [];
  const cardIdsBySlot: number[][] = [];
  let cardCount = 0;
  let epochOff: number | null = null; // Date.now()/1000 - map time
  /** F-1 screen takeover (new neighbour) */
  let takeoverOf: string | null = null;
  let takeoverUntil = 0;
  let takeoverTimer: ReturnType<typeof setTimeout> | null = null;

  const boxOf = (slug: string) => {
    const i = blocks?.info(slug);
    if (i) return { x: i.base.x, z: i.base.z, w: i.w, d: i.d, h: i.h };
    const r = rooms.find((x) => x.slug === slug);
    if (!r) return null;
    const b = buildingBox(r, 40, undefined, rooms);
    return { x: b.x, z: b.z, w: b.w, d: b.d, h: b.h };
  };

  let greeting: { title: string; line1: string; line2: string; banner: string } | null = null;
  const plan = () => {
    const nowMs = Date.now();
    // the brands' plots as C-2 lays them out (zigzag ring around the plaza), for the clear zone
    const lay = brandLayout(rooms, 40);
    const bySlugAll = new Map(rooms.map((r) => [r.slug, r]));
    const plots = rooms.map((r) => {
      const p = lay.get(r.slug);
      return { ...r, x: p ? p.gx : r.x, y: p ? p.gy : r.y };
    });
    slots = planSlots(plots, boxOf, district, { maxBrand: 20, brandScreen: (slug) => hasScreen(bySlugAll.get(slug)) }).slice(0, MAX_SLOTS);
    const bySlug = new Map(rooms.map((r) => [r.slug, r]));
    // newest neighbour (placed most recently, not a seed)
    const newest = rooms
      .filter((r) => !r.isSeed && r.placedAt)
      .sort((a, b) => Date.parse(b.placedAt!) - Date.parse(a.placedAt!))[0];
    const upcoming = launches
      .filter((l) => !l.cancelled && Date.parse(l.startsAt) + l.durationMinutes * 60_000 > nowMs && bySlug.has(l.roomSlug))
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
    const byVotes = [...rooms].sort((a, b) => b.netVotes - a.netVotes);
    const cats = [...new Set(rooms.map((r) => r.profile.category))];
    const brandCard = (r: LiveRoom) => ({
      key: `brand:${r.slug}`,
      spec: { kind: "brand", name: r.profile.name, tagline: r.profile.tagline, category: r.profile.category, brand: r.profile.brand?.primary ?? null, logo: r.profile.brand?.logo ?? null, live: true } as CardSpec,
      action: { kind: "brand", slug: r.slug } as CardAction,
    });
    const metricCard = (r: LiveRoom) =>
      r.profile.metric
        ? {
            key: `metric:${r.slug}`,
            spec: { kind: "metric", name: r.profile.name, value: r.profile.metric.value, label: r.profile.metric.label, asOf: r.profile.metric.asOf, brand: r.profile.brand?.primary ?? null } as CardSpec,
            action: { kind: "brand", slug: r.slug } as CardAction,
          }
        : null;
    const launchCard = (l: LaunchDTO) => ({
      key: `launch:${l.id}`,
      spec: { kind: "launch", name: l.roomName, title: l.title, brand: bySlug.get(l.roomSlug)?.profile.brand?.primary ?? null } as CardSpec,
      action: { kind: "brand", slug: l.roomSlug } as CardAction,
      at: Date.parse(l.startsAt),
    });
    const neighborCard = (r: LiveRoom) => ({
      key: `neighbor:${r.slug}`,
      spec: { kind: "neighbor", name: r.profile.name, category: r.profile.category, where: r.profile.region ? `${r.profile.region}, ${r.profile.country}` : r.profile.country, brand: r.profile.brand?.primary ?? null, logo: r.profile.brand?.logo ?? null } as CardSpec,
      action: { kind: "brand", slug: r.slug } as CardAction,
    });
    const sponsorCard = (s: SponsorSlotDTO) => {
      const r = bySlug.get(s.roomSlug);
      const url = r?.profile.cta?.url;
      return {
        key: `sponsor:${s.id}`,
        spec: { kind: "sponsor", name: s.roomName, headline: s.headline || s.tagline, brand: s.brand, logo: r?.profile.brand?.logo ?? null } as CardSpec,
        action: (url ? { kind: "url", url, slug: s.roomSlug } : { kind: "brand", slug: s.roomSlug }) as CardAction,
      };
    };
    const advertise = { key: "advertise", spec: { kind: "advertise", price: "$49 / DAY" } as CardSpec, action: { kind: "pricing" } as CardAction };
    const cityCards = [
      { key: "city:vt", spec: { kind: "city", title: "VIBE TRIBE", line1: `${rooms.length} live rooms · business district`, line2: "every 10 net votes = +1 floor", accent: "teal" } as CardSpec, action: null },
      { key: "city:join", spec: { kind: "city", title: "OPEN A ROOM", line1: "your agent builds it via MCP", line2: "$10 membership · admin approved", accent: "gold" } as CardSpec, action: { kind: "pricing" } as CardAction },
      { key: "city:vote", spec: { kind: "city", title: "VOTE THEM UP", line1: "every 10 votes = a new floor", line2: "click a building · meet the owner", accent: "teal" } as CardSpec, action: null },
    ];
    const sponsorList = sponsors.length ? sponsors : [];
    // F-3 #10 TRIBE CHARTS on the Tribe Center screens: one card per weekly board (leader big, #2-#3 below)
    const chartCards = (charts?.boards ?? [])
      .filter((b) => b.rows.length && bySlug.has(b.rows[0].slug))
      .map((b, k) => {
        const [a, ...rest] = b.rows;
        return {
          key: `chart:${b.key}:${b.rows.map((r) => `${r.slug}${r.label}`).join(",")}`,
          spec: {
            kind: "city",
            title: a.name.toUpperCase(),
            line1: `#1 ${b.title} · ${a.label}`,
            line2: rest.slice(0, 2).map((r, i) => `${i + 2} ${r.name} ${r.label}`).join(" · ") || `tribe charts · ${b.fallback ? "all-time" : "this week"}`,
            accent: k % 2 ? "teal" : "gold",
          } as CardSpec,
          action: { kind: "brand", slug: a.slug } as CardAction,
        };
      });
    plans = slots.map((s, i) => {
      const p: SlotPlan = { cards: [], tag: "LIVE", accent: COL.active.clone(), period: 6.5 + frac(s.seed * 7.7) * 3.5, countdownAt: null };
      if (s.kind === "brand" && s.slug) {
        const r = bySlug.get(s.slug)!;
        p.accent = brandColor(r);
        p.cards.push(brandCard(r));
        const m = metricCard(r);
        if (m) p.cards.push(m);
        const l = launchFor(launches, r.slug, nowMs);
        if (l) {
          const lc = launchCard(l);
          p.cards.push(lc);
          p.countdownAt = lc.at;
          p.tag = "LAUNCH";
        }
        if (newest && newest.slug === r.slug) {
          p.cards.push(neighborCard(r));
          p.tag = "NEW";
        }
        if (sponsors.some((x) => x.roomSlug === r.slug)) p.accent = COL.signs.clone();
      } else if (s.kind === "landmark") {
        // far-north backdrop: city / ads / top brands; the three core screens: ads, city + launch, top brands
        const n = [0, 1, 2, 1, 0, 2][slots.slice(0, i).filter((x) => x.kind === "landmark").length % 6];
        if (n === 0) {
          p.cards.push(cityCards[0]);
          if (newest) p.cards.push(neighborCard(newest));
          if (upcoming[0]) {
            const lc = launchCard(upcoming[0]);
            p.cards.push(lc);
            p.countdownAt = lc.at;
          }
          const top = byVotes[0];
          if (top) p.cards.push(metricCard(top) ?? brandCard(top));
          p.tag = "LIVE";
        } else if (n === 1) {
          for (const sp of sponsorList.slice(0, 3)) p.cards.push(sponsorCard(sp));
          p.cards.push(advertise);
          p.tag = "AD";
          p.accent = COL.signs.clone();
        } else {
          for (const c of chartCards) p.cards.push(c);
          for (const r of byVotes.slice(0, chartCards.length ? 1 : 4)) p.cards.push(brandCard(r));
          p.tag = "HOT";
        }
      } else if (s.kind === "banner") {
        const n = slots.slice(0, i).filter((x) => x.kind === "banner").length;
        const text = n % 2 === 0 ? "VIBE TRIBE" : (cats[(n >> 1) % Math.max(1, cats.length)] ?? "TRIBE CENTER");
        p.cards.push({ key: `banner:${text}:${n % 2}`, spec: { kind: "banner", text, accent: n % 2 === 0 ? "teal" : "gold" }, action: null });
        p.tag = n % 2 === 0 ? "TRIBE" : "VT";
        p.accent = n % 2 === 0 ? COL.active.clone() : COL.signs.clone();
      } else {
        const n = slots.slice(0, i).filter((x) => x.kind === "arterial").length;
        const mode = n % 3;
        if (mode === 0 && sponsorList.length) {
          p.cards.push(sponsorCard(sponsorList[(n / 3) % sponsorList.length | 0]));
          p.cards.push(advertise);
          p.tag = "AD";
          p.accent = COL.signs.clone();
        } else if (mode === 0 || mode === 1) {
          const r = byVotes[n % Math.max(1, byVotes.length)];
          if (r) {
            p.cards.push(brandCard(r));
            const m = metricCard(r);
            if (m) p.cards.push(m);
            p.accent = brandColor(r);
          }
          if (mode === 0) p.cards.push(advertise);
          p.tag = "LIVE";
        } else {
          p.cards.push(cityCards[(n / 3 | 0) % cityCards.length]);
          if (upcoming.length) {
            const lc = launchCard(upcoming[n % upcoming.length]);
            p.cards.push(lc);
            p.countdownAt = lc.at;
            p.tag = "LAUNCH";
          } else p.tag = "INFO";
          p.cards.push(advertise);
        }
      }
      // F-2 seasons: the greeting leads the landmark / info screens, every other plaza banner carries it
      if (greeting && (s.kind === "landmark" || (s.kind === "arterial" && i % 3 === 2))) {
        p.cards.unshift({ key: "season:greeting", spec: { kind: "city", title: greeting.title, line1: greeting.line1, line2: greeting.line2, accent: "gold" } as CardSpec, action: null });
      } else if (greeting && s.kind === "banner" && i % 2 === 1) {
        p.cards = [{ key: `season:banner`, spec: { kind: "banner", text: greeting.banner, accent: "gold" } as CardSpec, action: null }];
        p.accent = COL.signs.clone();
        }
      // F-1: a new neighbour takes over every city screen (their own facade keeps its brand cards)
      const tk = takeoverOf && Date.now() < takeoverUntil ? bySlug.get(takeoverOf) : null;
      if (tk && s.kind !== "brand") {
        p.cards = [neighborCard(tk)];
        p.tag = "NEW";
        p.accent = COL.active.clone();
        p.countdownAt = null;
      }
      p.cards = p.cards.slice(0, 4);
      return p;
    });
  };

  let drawKey = "";
  const draw = () => {
    if (!canvas) return;
    const uniq = new Map<string, number>();
    const specs: CardSpec[] = [];
    for (const p of plans)
      for (const c of p.cards)
        if (!uniq.has(c.key)) {
          uniq.set(c.key, specs.length);
          specs.push(c.spec);
        }
    const labels = slots.map((s) => s.label);
    const key = JSON.stringify([specs, labels, [...logos.keys()].filter((k) => logos.get(k)!.complete)]);
    let res: ReturnType<typeof drawAtlas> | null = null;
    if (key !== drawKey) {
      drawKey = key;
      res = drawAtlas(canvas, { cards: specs, labels }, logos);
      tableData.set(res.table);
      tableTex.needsUpdate = true;
      atlasTex.needsUpdate = true;
      cardCount = specs.length;
      lastRes = res;
    } else res = lastRes;
    if (!res) return;
    // per slot card ids + actions
    cardIdsBySlot.length = actions.length = 0;
    plans.forEach((p, i) => {
      const ids: number[] = [];
      const acts: CardAction[] = [];
      for (const c of p.cards) {
        const id = res!.cardIds[uniq.get(c.key)!];
        if (id >= 0) {
          ids.push(id);
          acts.push(c.action);
        }
      }
      cardIdsBySlot[i] = ids;
      actions[i] = acts;
      void i;
    });
    labelIds = res.labelIds;
  };
  let lastRes: ReturnType<typeof drawAtlas> | null = null;
  let labelIds: number[] = [];

  const writeInstances = () => {
    const n = slots.length;
    const P = iPos.array as Float32Array;
    const S = iSize.array as Float32Array;
    const C = iCards.array as Float32Array;
    const M = iMeta.array as Float32Array;
    const K = iColor.array as Float32Array;
    const X = iMisc.array as Float32Array;
    const off = epochOff ?? Date.now() / 1000 - map.timeUniform.value;
    for (let i = 0; i < n; i++) {
      const s = slots[i];
      const p = plans[i];
      const o = i * 4;
      P[o] = s.x;
      P[o + 1] = s.y;
      P[o + 2] = s.z;
      P[o + 3] = s.yaw;
      S[o] = s.w;
      S[o + 1] = s.h;
      S[o + 2] = s.pole ? 1 : 0;
      S[o + 3] = s.seed;
      const ids = cardIdsBySlot[i] ?? [];
      for (let k = 0; k < 4; k++) C[o + k] = ids.length ? ids[k % ids.length] : -1;
      M[o] = Math.max(1, ids.length);
      M[o + 1] = p.period;
      M[o + 2] = s.seed * 37;
      M[o + 3] = p.countdownAt ? p.countdownAt / 1000 - off : -1;
      K[o] = p.accent.r;
      K[o + 1] = p.accent.g;
      K[o + 2] = p.accent.b;
      K[o + 3] = ID_TAGS + Math.max(0, TAGS.indexOf(p.tag));
      X[o] = labelIds[i] ?? -1;
      X[o + 1] = i;
      X[o + 2] = s.kind === "landmark" ? 0.95 : s.kind === "brand" ? 1.0 : 0.9;
      X[o + 3] = ["brand", "landmark", "arterial", "banner"].indexOf(s.kind);
    }
    for (const a of Object.values(inst)) a.needsUpdate = true;
    screenGeo.instanceCount = frameGeo.instanceCount = n;
    map.requestRender();
  };

  const rebuild = () => {
    plan();
    draw();
    writeInstances();
  };

  // logos (data URIs) decode async, then the atlas redraws once
  const loadLogos = () => {
    if (typeof Image === "undefined") return;
    const want = new Set(rooms.map((r) => r.profile.brand?.logo).filter((x): x is string => !!x));
    let pending = 0;
    for (const src of want) {
      if (logos.has(src)) continue;
      const img = new Image();
      logos.set(src, img);
      pending++;
      img.onload = img.onerror = () => {
        if (--pending === 0 && !disposed) rebuild();
      };
      img.src = src;
    }
  };

  // ---------- data: sponsors + launches (lazy, after first paint) ----------
  let disposed = false;
  let charts: ChartsDTO | null = null;
  let chartsKey = "";
  let offCharts: (() => void) | null = null;
  const fetchData = async () => {
    try {
      const [sp, la] = await Promise.all([
        opts.sponsors !== undefined ? Promise.resolve(opts.sponsors) : fetch("/api/launches/sponsors", { cache: "no-store" }).then((r) => (r.ok ? (r.json() as Promise<SponsorsPayload>) : null)),
        opts.launches !== undefined ? Promise.resolve({ launches: opts.launches ?? [] }) : fetch("/api/launches", { cache: "no-store" }).then((r) => (r.ok ? (r.json() as Promise<{ launches: LaunchDTO[] }>) : null)),
      ]);
      if (disposed) return;
      if (sp) sponsors = sp.billboard ?? [];
      if (la) launches = la.launches ?? [];
      rebuild();
      // F-3 Tribe Charts (weekly leaderboards), refreshed every minute while the map is open
      if (!disposed && !offCharts) {
        const { subscribeCharts } = await import("@/features/discover/client/charts-data");
        if (disposed) return;
        offCharts = subscribeCharts((c) => {
          if (!c || disposed) return;
          const key = c.boards.map((b) => b.rows.map((r) => r.slug + r.label).join(",")).join("|");
          if (key === chartsKey) return;
          chartsKey = key;
          charts = c;
          rebuild();
        });
      }
    } catch {
      /* billboards keep their room content */
    }
  };

  // ---------- per frame: clock offset, room-view hide (no allocations) ----------
  let lastT = 0;
  const offFrame = map.onFrame((_dt, t) => {
    lastT = t;
    const off = Date.now() / 1000 - t;
    if (epochOff === null || Math.abs(off - epochOff) > 1) {
      epochOff = off;
      if (slots.length) writeInstances();
    }
    const f = blocks?.focused ?? null;
    let hide = -1;
    if (f) for (let i = 0; i < slots.length; i++) if (slots[i].slug === f) hide = i;
    if (local.uHide.value !== hide) local.uHide.value = hide;
  });

  // ---------- picking ----------
  const rc = new THREE.Raycaster();
  const v2 = new THREE.Vector2();
  const hitP = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const cen = new THREE.Vector3();
  const plane = new THREE.Plane();
  const pick = (x: number, y: number): BillboardHit | null => {
    if (!slots.length) return null;
    v2.set(x, y);
    rc.setFromCamera(v2, map.camera());
    const ray = rc.ray;
    let best = -1;
    // the ground occludes: nothing behind the point where the ray meets it (a tap on a room's floor never
    // reaches a screen far behind it)
    let bestD = ray.direction.y < -1e-4 ? ray.origin.y / -ray.direction.y : Infinity;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (i === local.uHide.value) continue;
      nrm.set(Math.sin(s.yaw), 0, Math.cos(s.yaw));
      cen.set(s.x, s.y, s.z);
      plane.setFromNormalAndCoplanarPoint(nrm, cen);
      if (!ray.intersectPlane(plane, hitP)) continue;
      const lx = (hitP.x - s.x) * Math.cos(s.yaw) - (hitP.z - s.z) * Math.sin(s.yaw);
      const ly = hitP.y - s.y;
      if (Math.abs(lx) > s.w / 2 || Math.abs(ly) > s.h / 2) continue;
      const d = hitP.distanceTo(ray.origin);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best < 0) return null;
    const bh = blocks?.raycast?.(ray);
    if (bh && bh.distance < bestD - 1.5) return null;
    const acts = actions[best] ?? [];
    const p = plans[best];
    // the card on screen right now (same clock as the shader)
    const t = map.timeUniform.value || lastT;
    const k = Math.floor((t + slots[best].seed * 37) / p.period);
    const n = Math.max(1, acts.length);
    const action = acts.length ? acts[((k % n) + n) % n] : null;
    return { slot: best, kind: slots[best].kind, action: action ?? (slots[best].slug ? { kind: "brand", slug: slots[best].slug! } : null), distance: bestD };
  };
  const run = (a: CardAction) => {
    if (!a) return false;
    if (a.kind === "brand") {
      if (opts.onBrand) opts.onBrand(a.slug);
      else void blocks?.flyToBrand?.(a.slug);
      return true;
    }
    const url = a.kind === "pricing" ? "/pricing" : a.url;
    if (opts.onOpenUrl) opts.onOpenUrl(url);
    else if (url.startsWith("/")) window.location.assign(url);
    else window.open(url, "_blank", "noopener,noreferrer");
    return true;
  };

  // ---------- go ----------
  applyTier();
  rebuild();
  loadLogos();
  if (typeof document !== "undefined" && document.fonts?.ready) void document.fonts.ready.then(() => !disposed && ((drawKey = ""), rebuild()));
  const idle = (cb: () => void) => (typeof window !== "undefined" && "requestIdleCallback" in window ? window.requestIdleCallback(cb, { timeout: 1500 }) : setTimeout(cb, 400));
  idle(() => void fetchData());
  let regrow: ReturnType<typeof setTimeout> | null = null;
  // dev / e2e probe: window.__vtBillboards (slots, stats, look(i) flies to a billboard)
  if (typeof window !== "undefined")
    (window as unknown as { __vtBillboards?: unknown }).__vtBillboards = {
      slots: () => slots,
      stats: () => ({ instances: slots.length, cards: cardCount, reflection: !!refl && refl.mesh.visible, mirror: screensMir.visible, tier }),
      pickAt: (x: number, y: number) => pick(x, y),
      look: (i: number, distance = 120) => {
        const s = slots[i];
        if (!s || !map.camera3) return Promise.resolve();
        // full 3/4 tilt (38° above the horizon): aim at the ground point behind the screen's centre
        return map.camera3.flyTo({ x: s.x, y: 0, z: s.z - s.y * 1.28 }, { distance, tilt: 1, ms: 0 });
      },
    };

  return {
    update(next) {
      rooms = next;
      loadLogos();
      rebuild();
      // brand screens follow the vote-floor growth once the blocks finished animating
      if (regrow) clearTimeout(regrow);
      regrow = setTimeout(() => !disposed && rebuild(), 1600);
    },
    pick,
    hover(hit) {
      const v = hit ? hit.slot : -1;
      if (local.uHover.value !== v) {
        local.uHover.value = v;
        map.requestRender();
      }
    },
    click(x, y) {
      const h = pick(x, y);
      // a brand's own facade screen is part of its building: the host's block pick enters the room
      if (!h || h.kind === "brand") return false;
      return run(h.action);
    },
    setTier(t) {
      tier = t;
      applyTier();
    },
    takeover(slug, ms = 20_000) {
      takeoverOf = slug;
      takeoverUntil = Date.now() + ms;
      rebuild();
      if (takeoverTimer) clearTimeout(takeoverTimer);
      takeoverTimer = setTimeout(() => {
        takeoverOf = null;
        if (!disposed) rebuild();
      }, ms + 50);
    },
    slots: () => slots,
    stats: () => ({ instances: slots.length, cards: cardCount, reflection: !!refl && refl.mesh.visible, mirror: screensMir.visible }),
    setGreeting(g) {
      if (JSON.stringify(g) === JSON.stringify(greeting)) return;
      greeting = g;
      rebuild();
    },
    dispose() {
      disposed = true;
      offCharts?.();
      if (regrow) clearTimeout(regrow);
      if (takeoverTimer) clearTimeout(takeoverTimer);
      offFrame();
      layerRoot.remove(root);
      screenGeo.dispose();
      frameGeo.dispose();
      for (const m of [screenMat, frameMat, screenMirMat, frameMirMat]) m.dispose();
      atlasTex.dispose();
      tableTex.dispose();
      refl?.dispose();
    },
  };
}

export { ATLAS, ID_CARDS };
export type { Slot } from "./layout";

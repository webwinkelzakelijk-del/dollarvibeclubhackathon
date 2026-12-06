/**
 * R-2 — buildBrandSpace(spec): the whole customised brand space as ONE three.js group, for R-1's walk-in renderer
 * and the editor preview. Draw calls (fixed, independent of item count): shell 1 + items toon 1 + glow 1 + edges 1
 * + atlas (signs + media) 1 + particles 0..1 = at most 6.
 *
 * setSpec(next) diffs: theme / lighting / surfaces are uniform writes; items, signage, media and size rebuild only
 * their buffers. tick(t) only writes the shared uTime uniform (no per-frame allocations).
 */
import * as THREE from "three";
import { catalogItem, footprint } from "./catalog";
import { BUILDERS } from "./items";
import type { ItemDef, Part, Role } from "./items/parts";
import { Atlas, CELLS, type CellContent } from "./atlas";
import { makeAtlasMaterial, makeEdgeMaterial, makeGlowMaterial, makeLightUniforms, makeParticleMaterial, makeSurfaceMaterial, makeToonMaterial, type LightUniforms } from "./materials";
import { MeshAcc } from "./merge";
import { dimsOf, PARTICLES, SURFACE_STYLES, type BrandSpaceSpec, type Item, type Media, type Surface } from "./spec";
import { hexToRgb, LIGHTING_DEFS, mixRgb, PAL, stripColour, THEME_DEFS, tintColour, toneBrand, type Rgb, type ThemeColours } from "./themes";

export type BrandSpaceOptions = {
  /** room / brand name (signs fall back to it) */
  name: string;
  /** profile.brand.primary / accent (raw; toned into the palette here) */
  brand?: string | null;
  brandAccent?: string | null;
  /** profile.brand.logo (data URI) */
  logo?: string | null;
  tier?: 0 | 1 | 2 | 3 | 4;
  /** uploaded media id -> url (default /api/space/media/<id>) */
  mediaUrl?: (id: string) => string;
  /** YouTube URL -> thumbnail url (default /api/space/yt/<id>) */
  ytThumb?: (url: string) => string | null;
  /** max linear luminance of lit surfaces (default 0.28 = under the map's bloom threshold; raise it without bloom) */
  maxLuminance?: number;
  /** called when an async texture arrived (render on demand: request a frame) */
  onDirty?: () => void;
  /** hide the ceiling (third-person / editor views from above) */
  ceiling?: boolean;
  /** F-4: the room's downloadable files, listed on Downloads shelves without their own media */
  downloads?: { title: string; url?: string }[];
  /** draw the template's zone outlines on the floor (editor: true; walk-in: false by default) */
  zones?: boolean;
};

/** a media plane: corners BL, BR, TR, TL (front side faces `normal`), size in local units */
export type MediaSlot = { id: string; kind: string; media?: Media; center: THREE.Vector3; corners: THREE.Vector3[]; w: number; h: number; normal: THREE.Vector3 };

export type SpaceHit = { id: string; kind: string; media?: Media; point: THREE.Vector3; distance: number };

export type BrandSpace = {
  group: THREE.Group;
  readonly spec: BrandSpaceSpec;
  readonly dims: { w: number; d: number; h: number };
  uniforms: LightUniforms;
  setSpec(spec: BrandSpaceSpec): void;
  tick(timeSec: number): void;
  /** nearest item under a ray (editor selection; R-1: click a screen / poster / plinth) */
  pick(ray: THREE.Ray): SpaceHit | null;
  itemBox(id: string): THREE.Box3 | null;
  /** media slots in space-local units (R-1 / R-3: click targets, live-video planes, DOM overlays) */
  mediaSlots(): MediaSlot[];
  /** the template's named zones in local units (R-1 / R-3: meeting spots, spatial audio areas) */
  zones(): { id: string; kind: string; label?: string; box: THREE.Box3 }[];
  /** inside the door, looking at the back wall */
  spawn: { position: THREE.Vector3; lookAt: THREE.Vector3 };
  /** the doorway on the entrance wall (z = d/2), local units */
  door: { x: number; w: number; h: number; z: number };
  setCeiling(visible: boolean): void;
  /**
   * Cutaway for an orbiting third-person camera: (dirX, dirZ) = normalised horizontal view direction (camera ->
   * target, in the group's local frame). Walls whose inward normal points along it (smoothstep 0.2..0.55) fold down
   * to a 0.35 skirting, with their trim, strips, door frame, signs and wall-mounted items. One uniform write.
   */
  setCutaway(dirX: number, dirZ: number, on?: boolean | number): void;
  drawCalls(): number;
  dispose(): void;
};

export const DOOR_W = 2.4;
export const DOOR_H = 3;

const linear = (c: Rgb): Rgb => {
  const t = new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);
  return [t.r, t.g, t.b];
};
const setLin = (target: THREE.Color, c: Rgb) => target.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);

const YT = /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/;
const defaultYt = (url: string) => {
  const m = url.match(YT);
  return m ? `/api/space/yt/${m[1]}` : null;
};

/** the world matrix of an item (grid -> local space centre, quarter-turn rotation) */
export function itemMatrix(it: Pick<Item, "kind" | "x" | "z" | "r">, dims: { w: number; d: number }, out = new THREE.Matrix4()): THREE.Matrix4 {
  const [fw, fd] = footprint(it.kind, it.r);
  const cx = -dims.w / 2 + it.x + fw / 2;
  const cz = -dims.d / 2 + it.z + fd / 2;
  return out.makeRotationY((it.r % 4) * (Math.PI / 2)).setPosition(cx, 0, cz);
}

/** clamp an item so its footprint stays on the grid */
export function clampItem<T extends Pick<Item, "kind" | "x" | "z" | "r">>(it: T, dims: { w: number; d: number }): T {
  const [fw, fd] = footprint(it.kind, it.r);
  return { ...it, x: Math.max(0, Math.min(dims.w - fw, it.x)), z: Math.max(0, Math.min(dims.d - fd, it.z)) };
}

type Colours = { th: ThemeColours; brand: Rgb; brandRaw: Rgb; accent: Rgb; strip: Rgb | null; door: Rgb };

function colours(spec: BrandSpaceSpec, o: BrandSpaceOptions): Colours {
  const th = THEME_DEFS[spec.theme]?.colours ?? THEME_DEFS.midnight.colours;
  const rawHex = spec.accent ?? o.brand ?? undefined;
  const brandRaw = rawHex && /^#[0-9a-fA-F]{6}$/.test(rawHex) ? hexToRgb(rawHex) : PAL.active;
  const brand = toneBrand(rawHex, 0.42);
  const accent = mixRgb(toneBrand(o.brandAccent ?? rawHex ?? undefined, 0.3), PAL.shadows, 0.35);
  const strip = stripColour(spec.lighting.strips, brandRaw);
  const door = spec.door === "open" ? PAL.active : spec.door === "ring" ? PAL.signs : mixRgb(PAL.shadows, PAL.canvas, 0.2);
  return { th, brand, brandRaw, accent, strip, door };
}

function palette(c: Colours, tint: Item["tint"]): (r: Role) => Rgb {
  const t = tintColour(tint, c.th, c.brand, c.accent);
  const glowTint: Rgb =
    tint === "brand" ? mixRgb(c.brandRaw, PAL.outline, 0.12) : tint === "gold" ? PAL.signs : tint === "cream" ? PAL.outline : tint === "accent" ? mixRgb(c.accent, PAL.outline, 0.35) : PAL.active;
  const cache = new Map<Role, Rgb>();
  const raw = (r: Role): Rgb => {
    switch (r) {
      case "body":
        return c.th.furn;
      case "dark":
        return c.th.furnDark;
      case "light":
        return c.th.furnLight;
      case "tint":
        return t ?? c.th.furn;
      case "tintDark":
        return mixRgb(t ?? c.th.furn, PAL.canvas, 0.4);
      case "wood":
        return c.th.wood;
      case "metal":
        return c.th.metal;
      case "fabric":
        return t ? mixRgb(t, PAL.outline, 0.14) : c.th.fabric;
      case "leaf":
        return mixRgb(PAL.canvas, PAL.active, 0.46);
      case "leaf2":
        return mixRgb(PAL.canvas, PAL.active, 0.32);
      case "paper":
        return mixRgb(PAL.shadows, PAL.outline, 0.6);
      case "pot":
        return mixRgb(c.th.furnDark, PAL.shadows, 0.4);
      case "gold":
        return mixRgb(PAL.canvas, PAL.signs, 0.74);
      case "glass":
        return mixRgb(mixRgb(PAL.canvas, PAL.shadows, 0.6), PAL.active, 0.18);
      case "glow":
        return c.strip ?? PAL.active;
      case "glowTint":
        return glowTint;
      case "glowGold":
        return mixRgb(PAL.signs, PAL.canvas, 0.06);
      case "glowCream":
        return mixRgb(PAL.outline, PAL.signs, 0.12);
      case "screen":
        return mixRgb(PAL.active, PAL.canvas, 0.62);
      case "glowDoor":
        return c.door;
      case "trim":
        return c.th.trim;
    }
  };
  return (r) => {
    let v = cache.get(r);
    if (!v) cache.set(r, (v = linear(raw(r))));
    return v;
  };
}

/* --------------------------------------------------------------- shell --------------------------------------------------------------- */

function shellGeometry(dims: { w: number; d: number; h: number }): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const surf: number[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const quad = (p: THREE.Vector3[], n: [number, number, number], s: number, uvOf: (v: THREE.Vector3) => [number, number]) => {
    a.subVectors(p[1], p[0]);
    b.subVectors(p[2], p[0]);
    const flip = a.cross(b).dot(new THREE.Vector3(...n)) < 0;
    const order = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
    for (const i of order) {
      pos.push(p[i].x, p[i].y, p[i].z);
      nor.push(...n);
      const u = uvOf(p[i]);
      uv.push(u[0], u[1]);
      surf.push(s);
    }
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const { w, d, h } = dims;
  const x0 = -w / 2;
  const x1 = w / 2;
  const z0 = -d / 2;
  const z1 = d / 2;
  // floor (+y), ceiling (-y)
  quad([V(x0, 0, z0), V(x1, 0, z0), V(x1, 0, z1), V(x0, 0, z1)], [0, 1, 0], 1, (v) => [v.x, v.z]);
  quad([V(x0, h, z0), V(x1, h, z0), V(x1, h, z1), V(x0, h, z1)], [0, -1, 0], 2, (v) => [v.x, v.z]);
  // back wall (z0, faces +z), side walls
  quad([V(x0, 0, z0), V(x1, 0, z0), V(x1, h, z0), V(x0, h, z0)], [0, 0, 1], 0, (v) => [v.x, v.y]);
  quad([V(x0, 0, z0), V(x0, 0, z1), V(x0, h, z1), V(x0, h, z0)], [1, 0, 0], 0, (v) => [v.z, v.y]);
  quad([V(x1, 0, z0), V(x1, 0, z1), V(x1, h, z1), V(x1, h, z0)], [-1, 0, 0], 0, (v) => [-v.z, v.y]);
  // entrance wall (z1, faces -z) with the doorway
  const dx = DOOR_W / 2;
  quad([V(x0, 0, z1), V(-dx, 0, z1), V(-dx, h, z1), V(x0, h, z1)], [0, 0, -1], 0, (v) => [-v.x, v.y]);
  quad([V(dx, 0, z1), V(x1, 0, z1), V(x1, h, z1), V(dx, h, z1)], [0, 0, -1], 0, (v) => [-v.x, v.y]);
  quad([V(-dx, DOOR_H, z1), V(dx, DOOR_H, z1), V(dx, h, z1), V(-dx, h, z1)], [0, 0, -1], 0, (v) => [-v.x, v.y]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("aSurf", new THREE.Float32BufferAttribute(surf, 1));
  g.computeBoundingSphere();
  return g;
}

/** trim, strips, door frame and corner lines in world space (merged with the items) */
function shellParts(dims: { w: number; d: number; h: number }, strips: boolean): Part[] {
  const { w, d, h } = dims;
  const P: Part[] = [];
  const BACK: [number, number] = [0, 1];
  const LEFT: [number, number] = [1, 0];
  const RIGHT: [number, number] = [-1, 0];
  const FRONT: [number, number] = [0, -1];
  // the wall (inward normal) a part at (x, z) belongs to, for the cutaway
  const wallOf = (x: number, z: number): [number, number] | undefined =>
    z <= -d / 2 + 0.2 ? BACK : z >= d / 2 - 0.2 ? FRONT : x <= -w / 2 + 0.2 ? LEFT : x >= w / 2 - 0.2 ? RIGHT : undefined;
  const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number, c: Role, e = false): Part => ({ s: "box", p: [x, y + sy / 2, z], d: [sx, sy, sz], c, e, n: wallOf(x, z) });
  const bb = 0.14;
  const t = 0.05;
  // baseboards
  P.push(box(0, 0, -d / 2 + t / 2, w, bb, t, "trim"), box(-w / 2 + t / 2, 0, 0, t, bb, d, "trim"), box(w / 2 - t / 2, 0, 0, t, bb, d, "trim"));
  P.push(box(-(w / 2 + DOOR_W / 2) / 2, 0, d / 2 - t / 2, w / 2 - DOOR_W / 2, bb, t, "trim"), box((w / 2 + DOOR_W / 2) / 2, 0, d / 2 - t / 2, w / 2 - DOOR_W / 2, bb, t, "trim"));
  // cornice
  P.push(box(0, h - 0.16, -d / 2 + 0.06, w, 0.16, 0.12, "trim"), box(-w / 2 + 0.06, h - 0.16, 0, 0.12, 0.16, d, "trim"), box(w / 2 - 0.06, h - 0.16, 0, 0.12, 0.16, d, "trim"), box(0, h - 0.16, d / 2 - 0.06, w, 0.16, 0.12, "trim"));
  if (strips) {
    const y = h - 0.22;
    P.push(box(0, y, -d / 2 + 0.03, w - 0.2, 0.05, 0.04, "glow"), box(-w / 2 + 0.03, y, 0, 0.04, 0.05, d - 0.2, "glow"), box(w / 2 - 0.03, y, 0, 0.04, 0.05, d - 0.2, "glow"), box(0, y, d / 2 - 0.03, w - 0.2, 0.05, 0.04, "glow"));
    // low strip along the back wall
    P.push(box(0, bb + 0.02, -d / 2 + 0.03, w - 0.4, 0.03, 0.03, "glow"));
  }
  // door frame (policy colour) + threshold
  const dz = d / 2 - 0.04;
  P.push(box(-DOOR_W / 2 - 0.05, 0, dz, 0.1, DOOR_H, 0.1, "glowDoor"), box(DOOR_W / 2 + 0.05, 0, dz, 0.1, DOOR_H, 0.1, "glowDoor"), box(0, DOOR_H, dz, DOOR_W + 0.2, 0.1, 0.1, "glowDoor"));
  P.push(box(0, 0, d / 2 - 0.3, DOOR_W, 0.02, 0.6, "dark"));
  return P;
}

function shellEdges(dims: { w: number; d: number; h: number }, out: number[], cut: number[]): void {
  const { w, d, h } = dims;
  const x0 = -w / 2;
  const x1 = w / 2;
  const z0 = -d / 2;
  const z1 = d / 2;
  const r = Math.SQRT1_2;
  const L = (a: number[], b: number[], n: [number, number]) => {
    out.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    cut.push(n[0], n[1], n[0], n[1]);
  };
  for (const y of [0.002, h]) {
    L([x0, y, z0], [x1, y, z0], [0, 1]);
    L([x0, y, z0], [x0, y, z1], [1, 0]);
    L([x1, y, z0], [x1, y, z1], [-1, 0]);
    L([x0, y, z1], [-DOOR_W / 2, y, z1], [0, -1]);
    L([DOOR_W / 2, y, z1], [x1, y, z1], [0, -1]);
  }
  // corners fold with either of their walls (diagonal normal)
  L([x0, 0, z0], [x0, h, z0], [r, r]);
  L([x1, 0, z0], [x1, h, z0], [-r, r]);
  L([x0, 0, z1], [x0, h, z1], [r, -r]);
  L([x1, 0, z1], [x1, h, z1], [-r, -r]);
}

/* ------------------------------------------------------------- signs + media ------------------------------------------------------------- */

type Plane = { corners: THREE.Vector3[]; aspect: number; content: CellContent; itemId?: string; double?: boolean; n?: [number, number] };

function signPlanes(spec: BrandSpaceSpec, dims: { w: number; d: number; h: number }, o: BrandSpaceOptions, c: Colours, parts: Part[]): Plane[] {
  const out: Plane[] = [];
  const brandHex = "#" + new THREE.Color().setRGB(...mixRgb(c.brandRaw, PAL.outline, 0.1), THREE.SRGBColorSpace).getHexString(THREE.SRGBColorSpace);
  for (const s of spec.signage) {
    const logo = s.kind === "logo" && (s.logoMedia || o.logo);
    const text = s.text || spec.name || o.name;
    const content: CellContent = { t: "sign", sign: { ...s, kind: logo ? "logo" : "text" }, text, logo: o.logo ?? null, brand: brandHex };
    const cx = 0;
    let cy = 0;
    let cz = 0;
    let w = 0;
    let h = 0;
    let face = 1;
    if (s.at === "lobby") {
      w = logo ? 1.7 : Math.min(6.4, dims.w * 0.42);
      h = logo ? 1.7 : w * 0.2;
      cy = dims.h - 0.55 - h / 2;
      cz = -dims.d / 2 + 0.1;
      parts.push({ s: "box", p: [0, cy, cz - 0.05], d: [w + 0.5, h + 0.4, 0.08], c: "dark", e: true, n: [0, 1] });
      parts.push({ s: "box", p: [0, cy - h / 2 - 0.26, cz - 0.02], d: [w + 0.3, 0.04, 0.04], c: s.style === "gold" ? "glowGold" : s.style === "neon" ? "glow" : "glowCream", n: [0, 1] });
    } else if (s.at === "roof") {
      w = logo ? 1.6 : Math.min(4.2, dims.w * 0.3);
      h = logo ? 1.6 : w * 0.26;
      cy = dims.h - 0.75 - h / 2;
      cz = dims.d * 0.16;
      parts.push({ s: "box", p: [0, cy, cz], d: [w + 0.3, h + 0.24, 0.1], c: "dark", e: true });
      for (const x of [-w / 2, w / 2]) parts.push({ s: "box", p: [x, cy + h / 2 + 0.12 + (dims.h - cy - h / 2 - 0.12) / 2, cz], d: [0.02, dims.h - cy - h / 2 - 0.12, 0.02], c: "metal", e: false });
      cz += 0.056;
    } else {
      w = logo ? 0.9 : Math.min(3, dims.w * 0.24);
      h = logo ? 0.9 : w * 0.24;
      cy = Math.min(dims.h - 0.4 - h / 2, DOOR_H + 0.25 + h / 2);
      cz = dims.d / 2 - 0.1;
      face = -1;
      parts.push({ s: "box", p: [0, cy, cz + 0.05], d: [w + 0.3, h + 0.2, 0.08], c: "dark", e: true, n: [0, -1] });
    }
    const corners = [new THREE.Vector3(cx - (w / 2) * face, cy - h / 2, cz), new THREE.Vector3(cx + (w / 2) * face, cy - h / 2, cz), new THREE.Vector3(cx + (w / 2) * face, cy + h / 2, cz), new THREE.Vector3(cx - (w / 2) * face, cy + h / 2, cz)];
    out.push({ corners, aspect: w / h, content, n: s.at === "lobby" ? [0, 1] : s.at === "entrance" ? [0, -1] : undefined });
    if (s.at === "roof") {
      const bz = cz - 0.112;
      out.push({ corners: [new THREE.Vector3(w / 2, cy - h / 2, bz), new THREE.Vector3(-w / 2, cy - h / 2, bz), new THREE.Vector3(-w / 2, cy + h / 2, bz), new THREE.Vector3(w / 2, cy + h / 2, bz)], aspect: w / h, content });
    }
  }
  return out;
}

function atlasGeometry(planes: Plane[], atlas: Atlas): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const cut: number[] = [];
  planes.slice(0, CELLS).forEach((p, i) => {
    const [u0, v0, u1, v1] = atlas.uvRect(i, p.aspect);
    const uvs = [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ];
    for (const k of [0, 1, 2, 0, 2, 3]) {
      pos.push(p.corners[k].x, p.corners[k].y, p.corners[k].z);
      uv.push(uvs[k][0], uvs[k][1]);
      cut.push(p.n?.[0] ?? 0, p.n?.[1] ?? 0);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("aCut", new THREE.Float32BufferAttribute(cut, 2));
  g.computeBoundingSphere();
  return g;
}

/** inward normal of the wall a wall-mounted item hugs (none when it stands free) */
function itemWall(it: Pick<Item, "kind" | "x" | "z" | "r">, dims: { w: number; d: number }): [number, number] {
  if (!catalogItem(it.kind)?.wall) return [0, 0];
  const [fw, fd] = footprint(it.kind, it.r);
  const r = it.r % 4;
  if (r === 0 && it.z === 0) return [0, 1];
  if (r === 1 && it.x === 0) return [1, 0];
  if (r === 2 && it.z + fd >= dims.d) return [0, -1];
  if (r === 3 && it.x + fw >= dims.w) return [-1, 0];
  return [0, 0];
}

/* ---------------------------------------------------------------- build ---------------------------------------------------------------- */

export function buildBrandSpace(initial: BrandSpaceSpec, opts: BrandSpaceOptions): BrandSpace {
  const tier = opts.tier ?? 3;
  const lo = tier <= 1;
  const group = new THREE.Group();
  group.name = "brand-space";
  const L = makeLightUniforms();
  L.uFlat.value = tier === 0 ? 1 : 0;
  if (opts.maxLuminance) L.uMaxLum.value = opts.maxLuminance;
  const surfaceMat = makeSurfaceMaterial(L);
  const toonMat = makeToonMaterial(L);
  const glowMat = makeGlowMaterial(L);
  const edgeMat = makeEdgeMaterial(L);
  const atlas = new Atlas(
    { mediaUrl: opts.mediaUrl ?? ((id) => `/api/space/media/${id}`), ytThumb: opts.ytThumb ?? defaultYt },
    () => opts.onDirty?.(),
  );
  const atlasMat = makeAtlasMaterial(atlas.texture, L);
  const particleMat = makeParticleMaterial(L);

  const shell = new THREE.Mesh(new THREE.BufferGeometry(), surfaceMat);
  shell.name = "space-shell";
  const toon = new THREE.Mesh(new THREE.BufferGeometry(), toonMat);
  toon.name = "space-items";
  const glow = new THREE.Mesh(new THREE.BufferGeometry(), glowMat);
  glow.name = "space-glow";
  const edges = new THREE.LineSegments(new THREE.BufferGeometry(), edgeMat);
  edges.name = "space-edges";
  edges.visible = tier >= 2;
  const signs = new THREE.Mesh(new THREE.BufferGeometry(), atlasMat);
  signs.name = "space-atlas";
  const particles = new THREE.Points(new THREE.BufferGeometry(), particleMat);
  particles.name = "space-particles";
  particles.frustumCulled = false;
  group.add(shell, toon, glow, edges, signs, particles);
  if (opts.ceiling === false) surfaceMat.uniforms.uHideCeil.value = 1;

  let spec = initial;
  let dims = { ...dimsOf(spec) };
  const boxes = new Map<string, { box: THREE.Box3; kind: string; media?: Media }>();
  let slots: MediaSlot[] = [];
  let zoneList: { id: string; kind: string; label?: string; box: THREE.Box3 }[] = [];
  const spawn = { position: new THREE.Vector3(), lookAt: new THREE.Vector3() };
  const door = { x: 0, w: DOOR_W, h: DOOR_H, z: 0 };

  const applyLook = () => {
    const c = colours(spec, opts);
    const lt = LIGHTING_DEFS[spec.lighting.preset] ?? LIGHTING_DEFS.studio;
    L.uL.value.set(...lt.dir).normalize();
    setLin(L.uKey.value, lt.key);
    setLin(L.uAmb.value, lt.ambient);
    L.uRamp.value.set(...lt.ramp);
    L.uLevel.value = spec.lighting.level;
    L.uGlow.value = lt.glow;
    L.uWallGrad.value = lt.wallGrad;
    const wash = THEME_DEFS[spec.theme]?.brandWall ?? 0;
    const surf = (s: Surface, base: Rgb): Rgb => {
      const t = tintColour(s.tint, c.th, c.brand, c.accent);
      return t ? mixRgb(base, t, s.amount) : base;
    };
    const U = surfaceMat.uniforms;
    setLin(U.uBase.value[0], surf(spec.walls, wash ? mixRgb(c.th.wall, c.brand, wash) : c.th.wall));
    setLin(U.uBase.value[1], surf(spec.floor, c.th.floor));
    setLin(U.uBase.value[2], surf(spec.ceiling, c.th.ceiling));
    U.uStyle.value.set(SURFACE_STYLES.indexOf(spec.walls.style), SURFACE_STYLES.indexOf(spec.floor.style), SURFACE_STYLES.indexOf(spec.ceiling.style));
    U.uScale.value.set(spec.walls.scale, spec.floor.scale, spec.ceiling.scale);
    setLin(U.uLine.value, c.strip ?? PAL.active);
  };

  const rebuildShell = () => {
    shell.geometry.dispose();
    shell.geometry = shellGeometry(dims);
    spawn.position.set(0, 1.6, dims.d / 2 - 1.6);
    spawn.lookAt.set(0, 1.4, -dims.d / 2);
    door.z = dims.d / 2;
  };

  const rebuildContent = () => {
    const c = colours(spec, opts);
    const acc = new MeshAcc(lo);
    const I = new THREE.Matrix4();
    acc.add(shellParts(dims, !!c.strip), I, palette(c, "neutral"), undefined, true);
    shellEdges(dims, acc.epos, acc.ecut);
    boxes.clear();
    const planes: Plane[] = [];
    // signage first (its plates go into the toon mesh)
    const signParts: Part[] = [];
    planes.push(...signPlanes(spec, dims, opts, c, signParts));
    acc.add(signParts, I, palette(c, "neutral"));
    const M = new THREE.Matrix4();
    const S = new THREE.Matrix4();
    const brandHex = "#" + new THREE.Color().setRGB(...mixRgb(c.brandRaw, PAL.outline, 0.1), THREE.SRGBColorSpace).getHexString(THREE.SRGBColorSpace);
    slots = [];
    for (const raw of spec.items) {
      const meta = catalogItem(raw.kind);
      const build = BUILDERS[raw.kind as keyof typeof BUILDERS];
      if (!meta || !build) continue;
      const it = clampItem(raw, dims);
      itemMatrix(it, dims, M);
      let d: ItemDef;
      try {
        d = build(it.variant % Math.max(1, meta.variants.length), meta.fp[0], meta.fp[1]);
      } catch {
        continue;
      }
      const box = new THREE.Box3();
      const wallN = itemWall(it, dims);
      acc.add(d.parts, M, palette(c, it.tint), box, true, wallN);
      boxes.set(it.id, { box, kind: it.kind, media: it.media });
      if (meta.media && d.slot && planes.length < CELLS) {
        const sl = d.slot;
        S.makeRotationFromEuler(new THREE.Euler(sl.rx ?? 0, sl.ry ?? 0, 0, "YXZ")).setPosition(sl.p[0], sl.p[1], sl.p[2]).premultiply(M);
        const z = 0.03 + planes.length * 0.003; // clear of the panel face + staggered, so neighbouring boards never share a depth
        const corners = [new THREE.Vector3(-sl.w / 2, -sl.h / 2, z), new THREE.Vector3(sl.w / 2, -sl.h / 2, z), new THREE.Vector3(sl.w / 2, sl.h / 2, z), new THREE.Vector3(-sl.w / 2, sl.h / 2, z)].map((v) => v.applyMatrix4(S));
        planes.push({ n: wallN, corners, aspect: sl.w / sl.h, content: { t: "media", media: it.media, name: spec.name || opts.name, brand: brandHex, kind: it.kind, downloads: opts.downloads }, itemId: it.id });
        const normal = new THREE.Vector3().subVectors(corners[1], corners[0]).cross(new THREE.Vector3().subVectors(corners[3], corners[0])).normalize();
        slots.push({ id: it.id, kind: it.kind, media: it.media, center: corners[0].clone().add(corners[2]).multiplyScalar(0.5), corners, w: sl.w, h: sl.h, normal });
      }
    }
    zoneList = spec.zones.map((zn) => {
      const x0 = -dims.w / 2 + zn.x;
      const z0 = -dims.d / 2 + zn.z;
      const w = Math.min(zn.w, dims.w - zn.x);
      const d = Math.min(zn.d, dims.d - zn.z);
      return { id: zn.id, kind: zn.kind, label: zn.label, box: new THREE.Box3(new THREE.Vector3(x0, 0, z0), new THREE.Vector3(x0 + w, dims.h, z0 + d)) };
    });
    if (opts.zones) {
      const zp: Part[] = [];
      const t = 0.03;
      for (const zn of zoneList) {
        const { min, max } = zn.box;
        const cx = (min.x + max.x) / 2;
        const cz = (min.z + max.z) / 2;
        const w = max.x - min.x - 0.2;
        const d = max.z - min.z - 0.2;
        const c: Role = "screen";
        zp.push(
          { s: "box", p: [cx, 0.012, min.z + 0.1], d: [w, 0.01, t], c },
          { s: "box", p: [cx, 0.012, max.z - 0.1], d: [w, 0.01, t], c },
          { s: "box", p: [min.x + 0.1, 0.012, cz], d: [t, 0.01, d], c },
          { s: "box", p: [max.x - 0.1, 0.012, cz], d: [t, 0.01, d], c },
        );
      }
      acc.add(zp, I, palette(c, "neutral"), undefined, false);
    }
    for (const m of [toon, glow, edges, signs]) m.geometry.dispose();
    toon.geometry = acc.toonGeometry();
    glow.geometry = acc.glowGeometry();
    edges.geometry = acc.edgeGeometry();
    atlas.draw(planes.map((p) => ({ content: p.content, aspect: p.aspect })));
    signs.geometry = atlasGeometry(planes, atlas);
    signs.visible = planes.length > 0;
  };

  const rebuildParticles = () => {
    const mode = PARTICLES.indexOf(spec.ambience.particles);
    particles.visible = mode > 0;
    particles.geometry.dispose();
    particles.geometry = new THREE.BufferGeometry();
    if (mode <= 0) return;
    const n = Math.round((tier <= 1 ? 40 : 80) + spec.ambience.density * (tier <= 1 ? 80 : 260));
    const seeds = new Float32Array(n * 4);
    let s = 1234567;
    const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < seeds.length; i++) seeds[i] = rnd();
    particles.geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
    particles.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const U = particleMat.uniforms;
    U.uMode.value = mode;
    U.uBox.value.set(dims.w - 0.4, dims.h - 0.2, dims.d - 0.4);
    const col = mode === 2 ? PAL.signs : mode === 3 || mode === 5 ? PAL.active : PAL.outline;
    setLin(U.uCol.value, col);
  };

  const keyOf = (s: BrandSpaceSpec) => ({
    shell: s.size,
    content: JSON.stringify([s.size, s.items, s.signage, s.theme, s.accent, s.lighting.strips, s.door, s.name, s.zones]),
    particles: JSON.stringify([s.size, s.ambience.particles, s.ambience.density]),
  });
  let keys = keyOf(spec);
  rebuildShell();
  rebuildContent();
  rebuildParticles();
  applyLook();

  const api: BrandSpace = {
    group,
    get spec() {
      return spec;
    },
    get dims() {
      return dims;
    },
    uniforms: L,
    setSpec(next) {
      const k = keyOf(next);
      spec = next;
      dims = { ...dimsOf(next) };
      if (k.shell !== keys.shell) rebuildShell();
      if (k.content !== keys.content) rebuildContent();
      if (k.particles !== keys.particles) rebuildParticles();
      keys = k;
      applyLook();
    },
    tick(t) {
      L.uTime.value = t;
    },
    pick(ray) {
      let best: SpaceHit | null = null;
      const p = new THREE.Vector3();
      for (const [id, b] of boxes) {
        if (!ray.intersectBox(b.box, p)) continue;
        const dist = p.distanceTo(ray.origin);
        if (!best || dist < best.distance) best = { id, kind: b.kind, media: b.media, point: p.clone(), distance: dist };
      }
      return best;
    },
    itemBox: (id) => boxes.get(id)?.box ?? null,
    mediaSlots: () => slots,
    zones: () => zoneList,
    spawn,
    door,
    setCeiling(v) {
      surfaceMat.uniforms.uHideCeil.value = v ? 0 : 1;
    },
    setCutaway(dx, dz, on = true) {
      const l = Math.hypot(dx, dz) || 1;
      L.uCut.value.set(dx / l, dz / l, typeof on === "number" ? on : on ? 1 : 0);
    },
    drawCalls: () => group.children.filter((c) => c.visible && ((c as THREE.Mesh).geometry?.getAttribute("position")?.count ?? 0) > 0).length,
    dispose() {
      for (const m of [shell, toon, glow, edges, signs, particles]) m.geometry.dispose();
      for (const m of [surfaceMat, toonMat, glowMat, edgeMat, atlasMat, particleMat]) m.dispose();
      atlas.dispose();
      group.removeFromParent();
    },
  };
  return api;
}

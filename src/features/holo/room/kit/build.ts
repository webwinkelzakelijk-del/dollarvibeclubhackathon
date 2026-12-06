/**
 * C-3 — the procedural ROOM KIT: every room is built in code from a RoomSpec (no models, no downloads).
 *
 * Room frame (local units): a 10 x 10 floor, x, z in [-5, 5], y up from the floor; the BACK corner is (-5, -5)
 * (the camera looks at it from +x +z), the left wall stands on x = -5, the right wall on z = -5, walls are 6 high.
 * The caller rotates the group so the back corner points away from its iso camera and scales it to the building.
 *
 * Output: ONE merged toon mesh (vertex colours), ONE merged glow mesh (teal strips, screens, gold lights), ONE
 * LineSegments of crease edges (dark ink), ONE textured quad pair (the owner's art on the big wall screen + the
 * brand name sign, one canvas atlas). The mainframe is a real console; its screen corners come back for the DOM
 * hotspot. Kits: studio, office, shop, tech, maker, lounge (from profile.building.style, else the category).
 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { LiveRoom } from "@/lib/rooms";
import { makeEdgeMaterial, makeGlowMaterial, makeScreenMaterial, makeToonMaterial } from "./toon";

export type KitName = "studio" | "office" | "shop" | "tech" | "maker" | "lounge";
/** an owner screen from profile.space.screens (space editor), drawn on the left wall */
export type SpecScreen = { id: string; kind: "image" | "text" | "youtube" | "product"; title: string; body: string; price: string; src: string; link: string | null };
export type AmbientEffect = "none" | "sparkles" | "confetti" | "aurora" | "snow";
export type RoomSpec = {
  kit: KitName;
  brand: THREE.Color;
  brand2: THREE.Color;
  name: string;
  sign: string;
  artUrl: string;
  seed: number;
  /** light strips: Active teal, or the owner's ambient light blended into it */
  strip: THREE.Color;
  stripDim: THREE.Color;
  screens: SpecScreen[];
  effect: AmbientEffect;
};
/** where an owner screen's image comes from: an uploaded media id or a same-origin path */
export const mediaUrl = (src: string) => (!src ? "" : /^(\/|https?:)/.test(src) ? src : `/api/space/media/${encodeURIComponent(src)}`);

export const ROOM_H = 6.2;

const hex = (h: string) => new THREE.Color(h);
const P = { canvas: hex("#10151D"), outline: hex("#F4F1E9"), signs: hex("#F2C06B"), active: hex("#72C6BD"), shadows: hex("#566675") };
const mix = (a: THREE.Color, b: THREE.Color, t: number) => a.clone().lerp(b, t);
// one world with the city: Canvas darkness, Shadows-tinted surfaces, cream crease lines (the edges mesh), teal
// strips / screens as the only emissives, gold for the sign; only the brand accent + the owner's content differ
const C = {
  wall: mix(P.canvas, P.shadows, 0.5),
  wallPanel: mix(P.canvas, P.shadows, 0.68),
  wallDark: mix(P.canvas, P.shadows, 0.22),
  floor: mix(P.canvas, P.shadows, 0.34),
  floor2: mix(P.canvas, P.shadows, 0.26),
  trim: mix(P.canvas, P.shadows, 0.8),
  furn: mix(P.canvas, P.shadows, 0.46),
  furnDark: mix(P.canvas, P.shadows, 0.18),
  furnLight: mix(P.canvas, P.shadows, 0.85),
  paper: mix(P.shadows, P.outline, 0.3),
  leaf: mix(P.canvas, P.active, 0.42),
  leaf2: mix(P.canvas, P.active, 0.3),
  goldToon: mix(P.canvas, P.signs, 0.55),
  teal: P.active.clone().multiplyScalar(0.92),
  tealDim: P.active.clone().multiplyScalar(0.5),
  gold: P.signs.clone().multiplyScalar(0.95),
  screen: mix(P.active, P.canvas, 0.3),
};

export function kitFor(room: LiveRoom | null): KitName {
  const style = room?.profile.building?.style;
  if (style === "studio") return "studio";
  if (style === "office") return "office";
  if (style === "storefront") return "shop";
  if (style === "glass-tower") return "tech";
  if (style === "brick-loft") return "maker";
  if (style === "landmark") return "lounge";
  const c = (room?.profile.category ?? "").toLowerCase();
  if (/video|youtube|creator|media|podcast|music|stream/.test(c)) return "studio";
  if (/shop|store|retail|food|coffee|beauty|fashion/.test(c)) return "shop";
  if (/ai|dev|tech|software|cloud|data|tool|deploy/.test(c)) return "tech";
  if (/design|art|maker|craft|creative/.test(c)) return "maker";
  if (/community|club|culture|event/.test(c)) return "lounge";
  return "office";
}

export function specFor(room: LiveRoom | null, slug: string): RoomSpec {
  const b = room?.profile.brand;
  const brandRaw = hex(room?.profile.building?.facade ?? b?.primary ?? "#566675");
  const accRaw = hex(room?.profile.building?.accent ?? b?.accent ?? "#F4F1E9");
  let seed = 0;
  for (let i = 0; i < slug.length; i++) seed = (seed * 31 + slug.charCodeAt(i)) >>> 0;
  return {
    kit: kitFor(room),
    // brand colours, toned into the night palette so the room still reads as part of the world
    brand: mix(brandRaw, P.canvas, 0.5),
    brand2: mix(mix(accRaw, P.shadows, 0.5), P.canvas, 0.35),
    name: room?.profile.name ?? slug,
    sign: (room?.profile.building?.signText ?? room?.profile.name ?? slug).toUpperCase().slice(0, 24),
    artUrl: room?.artUrl ?? "",
    seed,
    ...stripOf(room),
    screens: screensOf(room),
    effect: (room?.profile.space?.ambient?.effect ?? "none") as AmbientEffect,
  };
}

function stripOf(room: LiveRoom | null) {
  const light = room?.profile.space?.ambient?.light;
  // the owner's ambient light tints the strips, kept half teal so the room stays in the city's palette
  const strip = light ? mix(hex(light), P.active, 0.5).multiplyScalar(0.92) : C.teal.clone();
  return { strip, stripDim: strip.clone().multiplyScalar(0.55) };
}

/** up to 2 owner screens: the lobby slot first, then any other slot */
function screensOf(room: LiveRoom | null): SpecScreen[] {
  const all = room?.profile.space?.screens ?? [];
  const sorted = [...all.filter((x) => x.slot === "lobby"), ...all.filter((x) => x.slot !== "lobby")];
  return sorted.slice(0, 2).map((x) => ({
    id: x.id,
    kind: x.kind,
    title: x.title ?? "",
    body: x.body ?? "",
    price: x.price ?? "",
    src: x.src ?? "",
    link: x.link ?? (x.kind === "youtube" && x.src && /^https?:/.test(x.src) ? x.src : null),
  }));
}

/* ------------------------------------------------------------------------------------------------ builder */
class Builder {
  toon: THREE.BufferGeometry[] = [];
  glow: THREE.BufferGeometry[] = [];
  private add(g: THREE.BufferGeometry, col: THREE.Color, glow: boolean, flat = false) {
    let geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    for (const k of Object.keys(geo.attributes)) if (k !== "position" && k !== "normal") geo.deleteAttribute(k);
    geo.clearGroups();
    if (flat || !geo.attributes.normal) geo.computeVertexNormals();
    const n = geo.attributes.position.count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      c[i * 3] = col.r;
      c[i * 3 + 1] = col.g;
      c[i * 3 + 2] = col.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(c, 3));
    (glow ? this.glow : this.toon).push(geo);
    geo = null as unknown as THREE.BufferGeometry;
  }
  /** axis-aligned box from min to max corner */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: THREE.Color, glow = false) {
    const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    this.add(g, col, glow);
  }
  /** chamfered slab: the face (u = along the wall, v = up) with cut corners, extruded `depth` along the axis */
  private chamferShape(w: number, h: number, c: number) {
    const s = new THREE.Shape();
    const x = w / 2;
    const y = h / 2;
    c = Math.min(c, w / 3, h / 3);
    s.moveTo(-x + c, -y);
    s.lineTo(x - c, -y);
    s.lineTo(x, -y + c);
    s.lineTo(x, y - c);
    s.lineTo(x - c, y);
    s.lineTo(-x + c, y);
    s.lineTo(-x, y - c);
    s.lineTo(-x, -y + c);
    s.closePath();
    return s;
  }
  /** panel on a wall facing +x (left wall): z range, y range, x from x0 to x0 + depth */
  panelX(x0: number, depth: number, z0: number, z1: number, y0: number, y1: number, c: number, col: THREE.Color, glow = false) {
    const g = new THREE.ExtrudeGeometry(this.chamferShape(z1 - z0, y1 - y0, c), { depth, bevelEnabled: false, curveSegments: 1 });
    g.rotateY(Math.PI / 2); // extrusion along +x, shape u along -z (symmetric)
    g.translate(x0, (y0 + y1) / 2, (z0 + z1) / 2);
    this.add(g, col, glow);
  }
  /** panel on a wall facing +z (right wall): x range, y range, z from z0 to z0 + depth */
  panelZ(z0: number, depth: number, x0: number, x1: number, y0: number, y1: number, c: number, col: THREE.Color, glow = false) {
    const g = new THREE.ExtrudeGeometry(this.chamferShape(x1 - x0, y1 - y0, c), { depth, bevelEnabled: false, curveSegments: 1 });
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, z0);
    this.add(g, col, glow);
  }
  /** chamfered slab lying on the floor (top face up): x, z range, y0..y0 + h */
  panelY(y0: number, h: number, x0: number, x1: number, z0: number, z1: number, c: number, col: THREE.Color, glow = false) {
    const g = new THREE.ExtrudeGeometry(this.chamferShape(x1 - x0, z1 - z0, c), { depth: h, bevelEnabled: false, curveSegments: 1 });
    g.rotateX(-Math.PI / 2); // extrusion +y, shape v -> -z
    g.translate((x0 + x1) / 2, y0, (z0 + z1) / 2);
    this.add(g, col, glow);
  }
  cyl(x: number, y0: number, z: number, r0: number, r1: number, h: number, col: THREE.Color, seg = 8, glow = false) {
    const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1);
    g.translate(x, y0 + h / 2, z);
    this.add(g, col, glow, true);
  }
  ico(x: number, y: number, z: number, r: number, col: THREE.Color, sy = 1) {
    const g = new THREE.IcosahedronGeometry(r, 0);
    g.scale(1, sy, 1);
    g.translate(x, y, z);
    this.add(g, col, false, true);
  }
  torusX(x: number, y: number, z: number, R: number, r: number, col: THREE.Color, glow = false) {
    const g = new THREE.TorusGeometry(R, r, 4, 16);
    g.rotateY(Math.PI / 4);
    g.translate(x, y, z);
    this.add(g, col, glow, true);
  }
}

/* --------------------------------------------------------------------------------------------- furniture */
function plant(b: Builder, x: number, z: number, s = 1) {
  b.cyl(x, 0, z, 0.32 * s, 0.4 * s, 0.7 * s, C.furnLight, 8);
  b.ico(x, 0.7 * s + 0.55 * s, z, 0.62 * s, C.leaf, 1.25);
  b.ico(x + 0.18 * s, 0.7 * s + 1.15 * s, z - 0.1 * s, 0.38 * s, C.leaf2, 1.2);
}
function desk(b: Builder, x0: number, z0: number, x1: number, z1: number, h = 1.15) {
  b.box(x0, h - 0.1, z0, x1, h, z1, C.furnLight);
  b.box(x0 + 0.05, 0, z0 + 0.05, x0 + 0.17, h - 0.1, z0 + 0.17, C.furnDark);
  b.box(x1 - 0.17, 0, z0 + 0.05, x1 - 0.05, h - 0.1, z0 + 0.17, C.furnDark);
  b.box(x0 + 0.05, 0, z1 - 0.17, x0 + 0.17, h - 0.1, z1 - 0.05, C.furnDark);
  b.box(x1 - 0.17, 0, z1 - 0.17, x1 - 0.05, h - 0.1, z1 - 0.05, C.furnDark);
}
/** monitor facing +x (camera side) or +z */
function monitor(b: Builder, x: number, y: number, z: number, facing: "x" | "z", w = 1.1) {
  if (facing === "x") {
    b.box(x - 0.05, y, z - 0.08, x + 0.05, y + 0.35, z + 0.08, C.furnDark);
    b.box(x - 0.06, y + 0.3, z - w / 2, x + 0.06, y + 0.3 + w * 0.6, z + w / 2, C.furnDark);
    b.box(x + 0.06, y + 0.36, z - w / 2 + 0.07, x + 0.08, y + 0.24 + w * 0.6, z + w / 2 - 0.07, C.screen, true);
  } else {
    b.box(x - 0.08, y, z - 0.05, x + 0.08, y + 0.35, z + 0.05, C.furnDark);
    b.box(x - w / 2, y + 0.3, z - 0.06, x + w / 2, y + 0.3 + w * 0.6, z + 0.06, C.furnDark);
    b.box(x - w / 2 + 0.07, y + 0.36, z + 0.06, x + w / 2 - 0.07, y + 0.24 + w * 0.6, z + 0.08, C.screen, true);
  }
}
function chair(b: Builder, x: number, z: number, back: "x" | "z" | "-x" | "-z") {
  b.cyl(x, 0, z, 0.32, 0.06, 0.55, C.furnDark, 6);
  b.box(x - 0.38, 0.55, z - 0.38, x + 0.38, 0.72, z + 0.38, C.furn);
  const t = 0.12;
  if (back === "x") b.box(x + 0.38 - t, 0.72, z - 0.38, x + 0.38, 1.6, z + 0.38, C.furn);
  if (back === "-x") b.box(x - 0.38, 0.72, z - 0.38, x - 0.38 + t, 1.6, z + 0.38, C.furn);
  if (back === "z") b.box(x - 0.38, 0.72, z + 0.38 - t, x + 0.38, 1.6, z + 0.38, C.furn);
  if (back === "-z") b.box(x - 0.38, 0.72, z - 0.38, x + 0.38, 1.6, z - 0.38 + t, C.furn);
}
/** a shelf unit against the left wall (x = -5), z range */
function shelves(b: Builder, z0: number, z1: number, rows: number, spec: RoomSpec, rnd: () => number) {
  const x0 = -4.98;
  const x1 = -4.2;
  b.box(x0, 0, z0, x1, 0.15, z1, C.furnDark);
  b.box(x0, 0, z0, x1, 0.1 + rows * 0.95, z0 + 0.1, C.furn);
  b.box(x0, 0, z1 - 0.1, x1, 0.1 + rows * 0.95, z1, C.furn);
  for (let r = 1; r <= rows; r++) {
    const y = r * 0.95;
    b.box(x0, y - 0.07, z0, x1, y, z1, C.furnLight);
    // items
    let z = z0 + 0.2;
    while (z < z1 - 0.4) {
      const w = 0.15 + rnd() * 0.25;
      const h = 0.4 + rnd() * 0.4;
      const pick = rnd();
      const col = pick < 0.25 ? spec.brand : pick < 0.45 ? C.goldToon : pick < 0.7 ? C.paper : C.wallPanel;
      if (z + w > z1 - 0.2) break;
      b.box(x0 + 0.1, y - (r === 1 ? 0.8 : 0.88) + 0.15, z, x0 + 0.55 + rnd() * 0.1, y - (r === 1 ? 0.8 : 0.88) + 0.15 + h * 0.75, z + w, col);
      z += w + 0.04 + (rnd() < 0.2 ? 0.35 : 0);
    }
  }
}
function rack(b: Builder, x0: number, z0: number, x1: number, z1: number, h: number) {
  b.box(x0, 0, z0, x1, h, z1, C.furnDark);
  const faceX = x1 + 0.005;
  for (let y = 0.35; y < h - 0.2; y += 0.42) {
    b.box(x1 - 0.02, y, z0 + 0.08, faceX + 0.02, y + 0.26, z1 - 0.08, C.furn);
    b.box(faceX + 0.02, y + 0.1, z0 + 0.15, faceX + 0.04, y + 0.15, z0 + 0.15 + (z1 - z0) * 0.45, C.teal, true);
  }
}

/* ------------------------------------------------------------------------------------------------ rooms */
/** an object visitors can click inside the room (room-local anchor) */
export type RoomSpot = { id: string; kind: "screen" | "sign" | "door" | "owner-screen"; label: string; at: THREE.Vector3; screen?: SpecScreen };
export type BuiltRoom = {
  spots: RoomSpot[];
  /** the ambient effect's material (uTime / uBuild), or null */
  fx: THREE.ShaderMaterial | null;
  group: THREE.Group;
  toon: THREE.ShaderMaterial;
  glow: THREE.ShaderMaterial;
  edges: THREE.ShaderMaterial;
  screen: THREE.ShaderMaterial;
  /** console screen corners (room-local) for the DOM hotspot: TL, TR, BR, BL */
  mf: THREE.Vector3[];
  /** room-local point above the brand sign */
  signAt: THREE.Vector3;
  setTier: (tier: number) => void;
  dispose: () => void;
};

export function buildRoom(spec: RoomSpec, tier: number): BuiltRoom {
  const b = new Builder();
  let s = spec.seed || 1;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const busyWall = spec.screens.length > 0;

  /* ---------- shell of the room: floor, two walls, corner column, cornices + light strips, door */
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      const x0 = -5 + i * 2.5;
      const z0 = -5 + j * 2.5;
      b.panelY(-0.25, 0.25, x0 + 0.03, x0 + 2.47, z0 + 0.03, z0 + 2.47, 0.18, (i + j) % 2 ? C.floor : C.floor2);
    }
  // left wall (x = -5) and right wall (z = -5)
  b.box(-5.35, -0.25, -5.35, -5, 6, 5, C.wall);
  b.box(-5.35, -0.25, -5.35, 5, 6, -5, C.wall);
  // skirting + floor light strip
  b.box(-5, 0, -5, -4.86, 0.45, 5, C.wallDark);
  b.box(-5, 0, -5, 5, 0.45, -4.86, C.wallDark);
  b.box(-4.86, 0.0, -4.86, -4.8, 0.06, 5, spec.stripDim, true);
  b.box(-4.86, 0.0, -4.86, 5, 0.06, -4.8, spec.stripDim, true);
  // panels: lower band + upper band
  const zs = [-4.6, -1.4, 1.8, 4.8];
  for (let k = 0; k < 3; k++) {
    b.panelX(-5, 0.1, zs[k] + 0.1, zs[k + 1] - 0.1, 0.65, 2.5, 0.22, C.wallPanel);
    b.panelX(-5, 0.06, zs[k] + 0.1, zs[k + 1] - 0.1, 2.75, 4.95, 0.3, C.wallPanel);
  }
  // cornices with the teal light strip under them (the room's light)
  b.box(-5, 5.3, -5, -4.6, 5.7, 5, C.trim);
  b.box(-5, 5.3, -5, 5, 5.7, -4.6, C.trim);
  b.box(-4.6, 5.22, -4.6, -4.5, 5.3, 5, spec.strip, true);
  b.box(-4.6, 5.22, -4.6, 5, 5.3, -4.5, spec.strip, true);
  b.box(-5, 5.7, -5, -4.85, 6.0, 5, C.wallDark);
  b.box(-5, 5.7, -5, 5, 6.0, -4.85, C.wallDark);
  // back corner column
  b.box(-5.05, 0, -5.05, -4.45, 6, -4.45, C.trim);
  b.box(-4.45, 1, -4.47, -4.42, 4.6, -4.45, spec.strip, true);
  // door on the left wall (front part)
  b.panelX(-5, 0.16, 2.0, 3.9, 0, 3.6, 0.35, C.wallDark);
  b.panelX(-4.84, 0.06, 2.25, 3.65, 0.25, 3.3, 0.28, C.furn);
  b.box(-4.8, 3.7, 2.2, -4.74, 3.8, 3.7, spec.strip, true);
  b.box(-4.78, 1.6, 3.4, -4.7, 2.0, 3.5, C.gold, true);

  /* ---------- right wall: big art screen + brand accent wall with the gold sign; the MAINFRAME console */
  // big screen frame (the art quad goes in front of it)
  b.panelZ(-5, 0.22, -4.3, -0.5, 1.15, 4.95, 0.3, C.furnDark);
  b.box(-4.3, 1.0, -4.78, -0.5, 1.08, -4.7, spec.strip, true);
  // brand accent wall
  b.panelZ(-5, 0.12, 0.1, 4.9, 0.6, 5.0, 0.3, spec.brand);
  b.panelZ(-4.88, 0.05, 0.5, 4.5, 4.05, 5.05, 0.2, C.wallDark); // sign plate (the sign texture sits on it)
  // the mainframe console (in front of the accent wall)
  const mx = 2.5;
  b.panelY(0, 0.12, mx - 1.2, mx + 1.2, -4.85, -3.35, 0.15, C.wallDark);
  b.box(mx - 1.05, 0.12, -4.8, mx + 1.05, 1.35, -3.55, C.furn);
  b.box(mx - 1.05, 1.35, -4.8, mx + 1.05, 1.5, -3.3, C.furnLight); // desk lip
  b.box(mx - 0.9, 1.5, -4.75, mx + 0.9, 3.0, -4.0, C.furnDark); // CRT housing
  b.box(mx - 0.78, 1.62, -4.0, mx + 0.78, 2.88, -3.94, C.furn); // bezel
  const scr = { x0: mx - 0.66, x1: mx + 0.66, y0: 1.72, y1: 2.78, z: -3.9 };
  b.box(scr.x0, scr.y0, -3.94, scr.x1, scr.y1, scr.z, C.screen, true);
  // text lines on the console screen
  for (let k = 0; k < 4; k++) b.box(scr.x0 + 0.12, 2.52 - k * 0.2, scr.z, scr.x0 + 0.3 + (0.9 - k * 0.17), 2.58 - k * 0.2, scr.z + 0.012, C.furnDark);
  // keyboard + LEDs + vents
  b.box(mx - 0.7, 1.5, -3.75, mx + 0.7, 1.58, -3.38, C.wallDark);
  b.box(mx + 0.55, 0.95, -3.548, mx + 0.68, 1.05, -3.54, C.gold, true);
  b.box(mx + 0.3, 0.95, -3.548, mx + 0.43, 1.05, -3.54, spec.strip, true);
  for (let k = 0; k < 4; k++) b.box(mx - 0.85, 0.3 + k * 0.14, -3.548, mx - 0.1, 0.36 + k * 0.14, -3.54, C.wallDark);
  b.box(mx - 0.95, 3.0, -4.6, mx - 0.85, 3.6, -4.5, C.furnLight); // antenna
  b.box(mx - 0.97, 3.6, -4.62, mx - 0.83, 3.7, -4.48, spec.strip, true);

  /* ---------- the kit */
  const kit = spec.kit;
  if (kit === "studio") {
    shelves(b, -4.3, -1.6, 3, spec, rnd);
    desk(b, -4.2, -1.0, -2.6, 1.6);
    monitor(b, -3.9, 1.15, 0.3, "x");
    chair(b, -1.9, 0.3, "x");
    // tripod camera aimed at the back corner + ring light
    // tripod + camera aimed at the desk
    const tx = 1.6;
    const tz = 2.6;
    for (const [dx, dz] of [[0.4, 0], [-0.25, 0.32], [-0.25, -0.32]]) b.box(tx + dx - 0.05, 0, tz + dz - 0.05, tx + dx + 0.05, 1.5, tz + dz + 0.05, C.furnDark);
    b.box(tx - 0.3, 1.5, tz - 0.3, tx + 0.3, 1.62, tz + 0.3, C.furn);
    b.box(tx - 0.45, 1.62, tz - 0.28, tx + 0.35, 2.05, tz + 0.28, C.furnDark);
    b.cyl(tx - 0.55, 1.68, tz, 0.17, 0.17, 0.3, C.furnLight, 8);
    b.box(tx - 0.1, 1.75, tz + 0.28, tx + 0.15, 1.9, tz + 0.3, C.gold, true);
    b.cyl(-0.4, 0, -0.9, 0.05, 0.05, 2.4, C.furnDark, 6);
    b.torusX(-0.4, 2.75, -0.9, 0.55, 0.06, spec.strip, true);
    // ON AIR light on the left wall (the owner's screens take that wall when they have any)
    if (!busyWall) {
      b.panelX(-5, 0.1, -1.2, 1.2, 4.0, 4.7, 0.15, C.wallDark);
      b.box(-4.9, 4.12, -1.0, -4.86, 4.58, 1.0, C.gold, true);
    }
    plant(b, 4.3, -2.6, 0.9);
  } else if (kit === "office") {
    shelves(b, -4.3, -2.2, 3, spec, rnd);
    // whiteboard on the left wall
    if (!busyWall) {
      b.panelX(-5, 0.08, -1.6, 1.4, 2.6, 4.6, 0.2, C.paper);
      for (let k = 0; k < 3; k++) b.box(-4.92, 3.0 + k * 0.45, -1.2, -4.9, 3.06 + k * 0.45, -0.1 + k * 0.4, k === 1 ? spec.brand : C.furn);
    }
    desk(b, -2.8, -0.6, -0.4, 1.0);
    monitor(b, -2.1, 1.15, 0.2, "x");
    chair(b, -0.1, 0.2, "x");
    desk(b, 0.6, 1.6, 3.4, 3.0);
    monitor(b, 2.0, 1.15, 1.9, "z");
    chair(b, 2.0, 3.6, "z");
    plant(b, -4.1, 4.0, 1);
    plant(b, 4.2, -2.4, 0.8);
  } else if (kit === "shop") {
    shelves(b, -4.5, -0.4, busyWall ? 3 : 4, spec, rnd);
    // counter (L) with the register
    b.panelY(0, 1.2, -1.2, 2.2, 1.2, 2.3, 0.2, C.furn);
    b.box(-1.2, 1.2, 1.2, 2.2, 1.3, 2.3, C.furnLight);
    b.box(-1.15, 0.2, 2.3, 2.15, 1.0, 2.34, spec.brand);
    monitor(b, 1.3, 1.3, 1.6, "z", 0.7);
    // display tables with products
    b.panelY(0, 0.8, -3.2, -1.6, 2.6, 4.2, 0.2, C.furnLight);
    for (let k = 0; k < 3; k++) b.box(-3.0 + k * 0.5, 0.8, 3.0, -2.7 + k * 0.5, 1.1 + rnd() * 0.3, 3.4, k === 1 ? C.goldToon : spec.brand2);
    plant(b, 4.2, 3.9, 1.2);
    plant(b, -0.2, -4.0, 0.9);
  } else if (kit === "tech") {
    const rh = busyWall ? 3.0 : 4.2;
    rack(b, -4.95, -4.3, -4.0, -3.0, rh);
    rack(b, -4.95, -2.8, -4.0, -1.5, rh);
    rack(b, -4.95, -1.3, -4.0, 0.0, rh);
    desk(b, -2.0, 0.6, 0.6, 2.0);
    monitor(b, -1.2, 1.15, 1.0, "z", 0.95);
    monitor(b, 0.0, 1.15, 1.0, "z", 0.95);
    chair(b, -0.6, 2.7, "z");
    // cable tray light on the floor
    b.box(-3.9, 0.0, -4.2, -3.8, 0.04, 0.0, spec.stripDim, true);
    plant(b, 4.0, 3.6, 1);
  } else if (kit === "maker") {
    shelves(b, -4.4, -1.2, 3, spec, rnd);
    // workbench with tools and a 3D printer
    b.panelY(1.05, 0.15, -2.4, 1.2, 0.6, 2.0, 0.15, C.goldToon);
    desk(b, -2.4, 0.6, 1.2, 2.0, 1.05);
    b.box(-2.0, 1.2, 0.9, -1.2, 2.0, 1.7, C.furnDark);
    b.box(-1.9, 1.3, 1.7, -1.3, 1.9, 1.72, spec.stripDim, true);
    b.box(-0.6, 1.2, 1.1, 0.4, 1.3, 1.5, spec.brand);
    b.cyl(0.8, 1.2, 1.3, 0.18, 0.12, 0.5, C.furnLight, 6);
    // pegboard on the left wall
    if (!busyWall) {
      b.panelX(-5, 0.08, -0.6, 1.6, 2.6, 4.5, 0.2, C.furn);
      for (let k = 0; k < 5; k++) b.box(-4.9, 3.0 + (k % 2) * 0.6, -0.3 + k * 0.4, -4.75, 3.4 + (k % 2) * 0.6, -0.2 + k * 0.4, k % 2 ? C.goldToon : C.furnLight);
    }
    chair(b, -0.6, 2.8, "z");
    plant(b, 4.1, 3.8, 1.2);
    plant(b, -4.2, 4.2, 0.8);
  } else {
    // lounge: rug, sofa, coffee table, a plinth with a gold piece
    b.panelY(0, 0.03, -3.4, 1.4, -1.6, 2.6, 0.3, spec.brand2);
    b.box(-4.6, 0, -1.4, -3.6, 0.9, 2.4, C.furn);
    b.box(-4.9, 0.9, -1.4, -4.5, 1.8, 2.4, C.furn);
    b.box(-4.6, 0.9, -1.4, -3.6, 1.3, -1.0, C.furn);
    b.box(-4.6, 0.9, 2.0, -3.6, 1.3, 2.4, C.furn);
    b.panelY(0.5, 0.12, -2.4, -0.8, -0.4, 1.4, 0.15, C.furnLight);
    b.box(-2.3, 0, -0.3, -2.2, 0.5, -0.2, C.furnDark);
    b.box(-1.0, 0, 1.2, -0.9, 0.5, 1.3, C.furnDark);
    b.panelY(0, 1.1, 0.6, 1.6, 2.6, 3.6, 0.12, C.furnLight);
    b.ico(1.1, 1.55, 3.1, 0.42, C.goldToon, 1.1);
    plant(b, -4.2, 4.1, 1.3);
    plant(b, 4.1, 3.4, 1.0);
  }

  /* ---------- the owner's screens (profile.space.screens) hang on the left wall's upper band */
  const SCR = [
    { z0: -4.4, z1: -1.6 },
    { z0: -1.2, z1: 1.6 },
  ].slice(0, spec.screens.length);
  const SY0 = 3.35;
  const SY1 = 4.95;
  for (const r of SCR) {
    b.panelX(-4.98, 0.22, r.z0 - 0.12, r.z1 + 0.12, SY0 - 0.12, SY1 + 0.12, 0.18, C.furnDark);
    b.box(-4.76, SY0 - 0.2, r.z0, -4.7, SY0 - 0.14, r.z1, spec.strip, true);
  }

  /* ---------- merge */
  const toonGeo = mergeGeometries(b.toon, false)!;
  const glowGeo = mergeGeometries(b.glow, false)!;
  for (const g of b.toon) g.dispose();
  for (const g of b.glow) g.dispose();
  const e1 = new THREE.EdgesGeometry(toonGeo, 24);
  const e2 = new THREE.EdgesGeometry(glowGeo, 24);
  const edgeGeo = mergeGeometries([e1, e2], false)!;
  e1.dispose();
  e2.dispose();

  const toon = makeToonMaterial();
  const glow = makeGlowMaterial();
  const edges = makeEdgeMaterial();
  const screen = makeScreenMaterial();
  for (const m of [toon, glow, edges, screen]) m.uniforms.uH.value = ROOM_H;

  const group = new THREE.Group();
  group.name = "holo-room:3d";
  // a Group's renderOrder is the sort key of everything under it (three's groupOrder): draw after the veil (990)
  group.renderOrder = 992;
  const toonMesh = new THREE.Mesh(toonGeo, toon);
  const glowMesh = new THREE.Mesh(glowGeo, glow);
  const edgeMesh = new THREE.LineSegments(edgeGeo, edges);
  toonMesh.renderOrder = 992;
  glowMesh.renderOrder = 993;
  edgeMesh.renderOrder = 995;

  /* ---------- the textured quads: the owner's art on the big screen + the gold sign (one canvas atlas) */
  const cv = document.createElement("canvas");
  cv.width = 512;
  // atlas rows: art 512 x 512, the sign strip 512 x 128, then two owner screens 512 x 320
  cv.height = 1280;
  const ctx = cv.getContext("2d")!;
  let disposed = false;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const paintSign = () => {
    ctx.clearRect(0, 512, 512, 128);
    ctx.fillStyle = "#0C1017";
    ctx.fillRect(0, 512, 512, 128);
    ctx.strokeStyle = "#F2C06B";
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 518, 500, 116);
    const mono = (typeof document !== "undefined" && getComputedStyle(document.documentElement).getPropertyValue("--font-holo-mono").trim()) || "ui-monospace, monospace";
    let size = 64;
    ctx.font = `600 ${size}px ${mono}`;
    while (ctx.measureText(spec.sign).width > 460 && size > 20) {
      size -= 2;
      ctx.font = `600 ${size}px ${mono}`;
    }
    ctx.fillStyle = "#F2C06B";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(spec.sign, 256, 576);
  };
  ctx.fillStyle = "#0C1017";
  ctx.fillRect(0, 0, 512, 512);
  paintSign();
  const wrap = (text: string, x: number, y: number, maxW: number, lh: number, maxLines: number) => {
    const words = text.split(/\s+/);
    let line = "";
    let n = 0;
    for (const w of words) {
      const t = line ? line + " " + w : w;
      if (ctx.measureText(t).width > maxW && line) {
        ctx.fillText(line, x, y + n * lh);
        line = w;
        if (++n >= maxLines) return;
      } else line = t;
    }
    if (line) ctx.fillText(line, x, y + n * lh);
  };
  const paintScreen = (k: number, sc: SpecScreen, img: HTMLImageElement | null) => {
    const y0 = 640 + k * 320;
    ctx.fillStyle = "#0C1017";
    ctx.fillRect(0, y0, 512, 320);
    const mono = getComputedStyle(document.documentElement).getPropertyValue("--font-holo-mono").trim() || "ui-monospace, monospace";
    if (img) {
      // cover
      const r = Math.max(512 / img.naturalWidth, 320 / img.naturalHeight);
      const w = img.naturalWidth * r;
      const h = img.naturalHeight * r;
      try {
        ctx.drawImage(img, (512 - w) / 2, y0 + (320 - h) / 2, w, h);
      } catch {}
    }
    if (sc.kind !== "image" || !img) {
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = "#72C6BD";
      ctx.font = `600 18px ${mono}`;
      ctx.fillText(sc.kind === "youtube" ? "▶ VIDEO" : sc.kind === "product" ? "PRODUCT" : "NOW", 28, y0 + 26);
      ctx.fillStyle = "#F4F1E9";
      ctx.font = `600 38px ${mono}`;
      wrap((sc.title || spec.name).toUpperCase(), 28, y0 + 64, 456, 44, 2);
      ctx.fillStyle = "#8593A1";
      ctx.font = `24px ${mono}`;
      wrap(sc.body, 28, y0 + 168, 456, 30, 3);
      if (sc.price) {
        ctx.fillStyle = "#F2C06B";
        ctx.font = `600 34px ${mono}`;
        ctx.textAlign = "right";
        ctx.fillText(sc.price, 484, y0 + 26);
      }
      if (sc.kind === "youtube") {
        ctx.fillStyle = "#72C6BD";
        ctx.beginPath();
        ctx.moveTo(430, y0 + 220);
        ctx.lineTo(430, y0 + 290);
        ctx.lineTo(490, y0 + 255);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.strokeStyle = "#72C6BD";
    ctx.lineWidth = 4;
    ctx.strokeRect(4, y0 + 4, 504, 312);
    tex.needsUpdate = true;
  };
  spec.screens.forEach((sc, k) => {
    paintScreen(k, sc, null);
    if (sc.kind === "image" && sc.src) {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => !disposed && paintScreen(k, sc, img);
      img.src = mediaUrl(sc.src);
    }
  });
  tex.needsUpdate = true;
  screen.uniforms.uMap.value = tex;
  screen.uniforms.uHas.value = 1;
  if (spec.artUrl) {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      if (disposed) return;
      ctx.clearRect(0, 0, 512, 512);
      ctx.fillStyle = "#0C1017";
      ctx.fillRect(0, 0, 512, 512);
      try {
        ctx.drawImage(img, 0, 0, 512, 512);
      } catch {}
      tex.needsUpdate = true;
    };
    img.src = spec.artUrl;
  }
  // quads in room-local coords; atlas v (flipY): art 0.6..1, sign 0.5..0.6, owner screen k: 0.25*(1-k)..0.25*(2-k)
  const quads: number[] = [];
  const uvs: number[] = [];
  const quadZ = (x0: number, x1: number, y0: number, y1: number, z: number, v0: number, v1: number) => {
    quads.push(x0, y0, z, x1, y0, z, x1, y1, z, x0, y0, z, x1, y1, z, x0, y1, z);
    uvs.push(0, v0, 1, v0, 1, v1, 0, v0, 1, v1, 0, v1);
  };
  // art screen: square, inside the frame (-4.3..-0.5, 1.15..4.95)
  quadZ(-4.15, -0.65, 1.3, 4.8, -4.76, 0.6, 1);
  // sign on the plate (0.5..4.5, 3.55..4.65)
  quadZ(0.62, 4.38, 4.12, 4.98, -4.82, 0.5, 0.6);
  // owner screens on the left wall, facing +x (screen-left = +z, so u runs from z1 to z0)
  SCR.forEach((r, k) => {
    const x = -4.74;
    const v0 = 0.25 * (1 - k);
    const v1 = v0 + 0.25;
    quads.push(x, SY0, r.z1, x, SY0, r.z0, x, SY1, r.z0, x, SY0, r.z1, x, SY1, r.z0, x, SY1, r.z1);
    uvs.push(0, v0, 1, v0, 1, v1, 0, v0, 1, v1, 0, v1);
  });
  const qGeo = new THREE.BufferGeometry();
  qGeo.setAttribute("position", new THREE.Float32BufferAttribute(quads, 3));
  qGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  const quadMesh = new THREE.Mesh(qGeo, screen);
  quadMesh.renderOrder = 994;

  group.add(toonMesh, glowMesh, quadMesh, edgeMesh);

  /* ---------- ambient effect (profile.space.ambient.effect): one Points draw call, animated from uTime */
  let fx: THREE.Points | null = null;
  let fxMat: THREE.ShaderMaterial | null = null;
  const MODE: Record<AmbientEffect, number> = { none: 0, sparkles: 1, confetti: 2, aurora: 3, snow: 4 };
  if (spec.effect !== "none") {
    const N = spec.effect === "aurora" ? 70 : 110;
    const seeds = new Float32Array(N * 3);
    for (let i = 0; i < N * 3; i++) seeds[i] = rnd();
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 3));
    const cols: Record<AmbientEffect, THREE.Color[]> = {
      none: [],
      sparkles: [P.outline, P.signs, P.outline],
      confetti: [P.signs, spec.strip, mix(spec.brand, P.outline, 0.3)],
      aurora: [spec.strip, spec.strip.clone().multiplyScalar(0.8), mix(spec.strip, P.outline, 0.4)],
      snow: [P.outline, P.outline, mix(P.outline, P.shadows, 0.3)],
    };
    const c = cols[spec.effect];
    fxMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute vec3 aSeed;
        uniform float uTime; uniform float uMode; uniform float uSize; uniform float uPx; uniform float uH;
        uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3;
        varying vec3 vC; varying float vA; varying float vH;
        void main() {
          vec3 p = vec3(-4.5 + aSeed.x * 9.0, 0.0, -4.5 + aSeed.z * 9.0);
          float t = uTime;
          if (uMode < 1.5) { p.y = 0.5 + aSeed.y * 4.8 + sin(t * 0.6 + aSeed.x * 20.0) * 0.15; vA = 0.2 + 0.8 * pow(0.5 + 0.5 * sin(t * 3.0 + aSeed.y * 40.0), 4.0); }
          else if (uMode < 2.5) { p.y = 5.6 - mod(t * 0.9 + aSeed.y * 6.0, 5.6); p.x += sin(t * 2.0 + aSeed.z * 9.0) * 0.2; vA = 0.85; }
          else if (uMode < 3.5) { p.y = 4.3 + aSeed.y * 1.2 + sin(t * 0.4 + aSeed.x * 6.0) * 0.2; vA = 0.3 + 0.3 * sin(t * 0.8 + aSeed.z * 12.0); }
          else { p.y = 5.6 - mod(t * 0.35 + aSeed.y * 6.0, 5.6); p.x += sin(t + aSeed.z * 7.0) * 0.15; vA = 0.75; }
          float pick = fract(aSeed.x * 7.31 + aSeed.z * 3.7);
          vC = pick < 0.34 ? uC1 : (pick < 0.67 ? uC2 : uC3);
          vH = p.y / uH;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = uSize * uPx * (uMode > 2.5 && uMode < 3.5 ? 1.6 : 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uBuild; uniform float uMode;
        varying vec3 vC; varying float vA; varying float vH;
        void main() {
          if (vH > uBuild * 1.02 + 0.001) discard;
          vec2 q = gl_PointCoord - 0.5;
          float d = length(q);
          float a = (uMode > 1.5 && uMode < 2.5) ? 1.0 : 1.0 - smoothstep(0.2, 0.5, d);
          if (a <= 0.01) discard;
          gl_FragColor = vec4(vC, a * vA * 0.8);
          #include <colorspace_fragment>
        }`,
      uniforms: {
        uTime: { value: 0 },
        uBuild: { value: 1 },
        uH: { value: ROOM_H },
        uMode: { value: MODE[spec.effect] },
        uSize: { value: spec.effect === "snow" ? 4 : 3 },
        uPx: { value: Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1) },
        uC1: { value: c[0] },
        uC2: { value: c[1] },
        uC3: { value: c[2] },
      },
      transparent: true,
      depthWrite: false,
    });
    fx = new THREE.Points(g, fxMat);
    fx.renderOrder = 996;
    group.add(fx);
  }
  for (const o of group.children) o.frustumCulled = false;

  const setTier = (t: number) => {
    edgeMesh.visible = true;
    toon.uniforms.uFlat.value = t >= 2 ? 0 : 1;
    // the map's bloom (tier >= 2) roughly doubles what bright surfaces emit: keep the toon colours under it
    toon.uniforms.uGain.value = t >= 2 ? 0.9 : 1;
    glow.uniforms.uGain.value = t >= 2 ? 0.8 : 1;
  };
  setTier(tier);

  return {
    group,
    toon,
    glow,
    edges,
    screen,
    mf: [new THREE.Vector3(scr.x0, scr.y1, scr.z), new THREE.Vector3(scr.x1, scr.y1, scr.z), new THREE.Vector3(scr.x1, scr.y0, scr.z), new THREE.Vector3(scr.x0, scr.y0, scr.z)],
    signAt: new THREE.Vector3(-5, 6.4, -5),
    spots: [
      { id: "screen", kind: "screen", label: "Visit website", at: new THREE.Vector3(-2.4, 3.05, -4.74) },
      { id: "sign", kind: "sign", label: "Share this room", at: new THREE.Vector3(2.5, 4.55, -4.8) },
      { id: "door", kind: "door", label: "Exit to the city", at: new THREE.Vector3(-4.82, 1.8, 2.95) },
      ...SCR.map((r, k) => ({
        id: `scr:${spec.screens[k].id}`,
        kind: "owner-screen" as const,
        label: spec.screens[k].title || (spec.screens[k].kind === "youtube" ? "Watch" : "Open"),
        at: new THREE.Vector3(-4.72, (SY0 + SY1) / 2, (r.z0 + r.z1) / 2),
        screen: spec.screens[k],
      })),
    ],
    fx: fxMat,
    setTier,
    dispose: () => {
      disposed = true;
      toonGeo.dispose();
      glowGeo.dispose();
      edgeGeo.dispose();
      qGeo.dispose();
      tex.dispose();
      toon.dispose();
      glow.dispose();
      edges.dispose();
      screen.dispose();
      fx?.geometry.dispose();
      fxMat?.dispose();
    },
  };
}

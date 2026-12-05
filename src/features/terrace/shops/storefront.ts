import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { emitOf, KIND, mixHex, Parts, type PBR } from "@/features/city3d/parts";
import { storefrontHeight, TERRACE, type StorefrontInput, type StorefrontOutput } from "@/lib/terraces";
import type { Rect, SignStyle } from "./atlases";
import type { StorefrontKit } from "./kit";
import { addProp } from "./props";
import { themeFor } from "./theme";
import { cloneNode, flatMaterials, flatten, KIT_HG, KIT_HT, loadedPacks, loadPacks, moduleFor, type Packs } from "./glb";
import { LAYOUTS } from "./layouts";
import { boxUV } from "@/features/terrace/materials";
import { animQuad } from "./anim";

/**
 * T-2 — one storefront per brand, copied from Kevin's reference (21-kevin-terrace-mall.jpg):
 *  • a RECESSED OPENING in the level's dark charcoal facade wall, with dark pilasters between
 *    neighbours and a dark header above the opening;
 *  • a BIG HORIZONTAL FASCIA SIGN mounted on the dark header across the shop width, in one of the
 *    reference's styles (brand panel, dark navy panel, white panel, illuminated light-box), logo left of
 *    a bold name, glowing at night;
 *  • a FULL-HEIGHT GLASS shopfront (slim black mullions) into a BRIGHT, WARM-LIT interior with its own
 *    floor colour, the agent's ROOM ART on the far walls + floor (room template mapping: the brief's
 *    room is literally the shop interior) and merchandise/furniture props for the category;
 *  • extra signage: a poster/screen on the pilaster, sometimes a projecting sign, a small entrance display;
 *  • premium/sponsored: gold sign frame + small SPONSORED tag; available: closed dark shutter with a small
 *    "AVAILABLE" sign (premium: gold "PREMIUM SPOT AVAILABLE", userData.claimUrl = "/pricing");
 *  • votes: tier ≥ 2 bigger sign, ≥ 3 mezzanine inside, ≥ 4 a lit crown sign on top; animated.
 * Facing "+z" (row along X) and "+x" (row along Z, the other back wall of the L) are supported.
 * Every mesh uses one of the kit's shared materials -> the structure can merge all units per material.
 */

const MATTE: PBR = [0.8, 0.03];
const SATIN: PBR = [0.42, 0.25];
const METAL: PBR = [0.3, 0.8];
const CHARCOAL = "#262a31";
const CHARCOAL_2 = "#1d2026";
const MULLION = "#14171c";
const WARM = "#ffe2b0";
const GOLD = "#F2C06B";

const lastTier = new Map<string, number>();
const easeOutBack = (t: number) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2);
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

type V3 = [number, number, number];
function quad(a: V3, b: V3, c: V3, d: V3, uv: [number, number][]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv.flat(), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}
const sub = (r: Rect, s: number, t: number): [number, number] => [r[0] + (r[2] - r[0]) * s, r[1] + (r[3] - r[1]) * t];
const UV4: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
/** +Z-facing rectangle in the local frame with an atlas rect. */
function face(x0: number, y0: number, x1: number, y1: number, z: number, r: Rect): THREE.BufferGeometry {
  return quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [sub(r, 0, 0), sub(r, 1, 0), sub(r, 1, 1), sub(r, 0, 1)]);
}
function merged(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (!geos.length) return null;
  // keep only the attributes every geometry has (kit glass has no uv; code quads do)
  const common = Object.keys(geos[0].attributes).filter((a) => geos.every((g) => g.getAttribute(a)));
  for (const g of geos) {
    for (const a of Object.keys(g.attributes)) if (!common.includes(a)) g.deleteAttribute(a);
    if (g.index) {
      const ni = g.toNonIndexed();
      g.copy(ni);
      g.setIndex(null);
      ni.dispose();
    }
  }
  const m = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());
  return m;
}

/**
 * Compose from the Blender kit when its packs are loaded; otherwise build the code version now and
 * swap in the kit version (same root object) as soon as the packs arrive.
 */
export type StorefrontDoor = {
  object: THREE.Object3D;
  anchor: () => THREE.Vector3;
  normal: () => THREE.Vector3;
  setHover: (on: boolean) => void;
  setPulse: (on: boolean) => void;
};
export function renderStorefront(kit: StorefrontKit, input: StorefrontInput): StorefrontOutput & { door?: StorefrontDoor } {
  const packs = loadedPacks();
  if (packs) return build(kit, input, packs);
  const out = build(kit, input, null);
  const root = out.object as THREE.Object3D;
  let current = out;
  let dead = false;
  // door state survives the code -> kit swap
  let hover = false;
  let pulse = false;
  const doorOf = (o: typeof out) => (o as StorefrontOutput & { door?: StorefrontDoor }).door;
  void loadPacks().then((p) => {
    if (!p || dead) return;
    const next = build(kit, input, p);
    const nroot = next.object as THREE.Object3D;
    current.dispose();
    root.clear();
    for (const c of [...nroot.children]) root.add(c);
    root.userData = nroot.userData;
    current = next;
    doorOf(next)?.setHover(hover);
    doorOf(next)?.setPulse(pulse);
    kit.onChange();
  });
  return {
    object: root,
    get topY() {
      return current.topY;
    },
    get pickables() {
      return current.pickables;
    },
    get door(): StorefrontDoor | undefined {
      const d = doorOf(current);
      if (!d) return undefined;
      return {
        get object() {
          return doorOf(current)!.object;
        },
        anchor: () => doorOf(current)!.anchor(),
        normal: () => doorOf(current)!.normal(),
        setHover(on: boolean) {
          hover = on;
          doorOf(current)?.setHover(on);
        },
        setPulse(on: boolean) {
          pulse = on;
          doorOf(current)?.setPulse(on);
        },
      };
    },
    update: (dt, t) => current.update?.(dt, t),
    setDaylight: (d) => current.setDaylight?.(d),
    dispose() {
      dead = true;
      current.dispose();
    },
  };
}

function build(kit: StorefrontKit, input: StorefrontInput, packs: Packs | null): StorefrontOutput & { door?: StorefrontDoor } {
  const { slot, room, quality } = input;
  const tier = Math.max(1, Math.min(TERRACE.maxTier, input.tier));
  const { x0, z0, x1, z1 } = slot.box;
  const alongX = (slot.facing as string) !== "+x"; // "+z": row along X; "+x": row along Z
  const W = alongX ? x1 - x0 : z1 - z0; // frontage
  const D = alongX ? z1 - z0 : x1 - x0; // depth
  const Ht = storefrontHeight(1); // facade wall height (constant per row; growth goes into signs/crown)
  const premium = slot.premium;
  const fasciaH = TERRACE.fasciaHeight;
  const Hg = Ht - fasciaH; // top of the opening
  const profile = room?.profile;
  const primary = profile?.brand?.primary ?? (premium ? GOLD : "#8f99a4");
  const rawAccent = profile?.brand?.accent;
  const accent = rawAccent && !/^#(f{6}|f4f1e9)$/i.test(rawAccent) ? rawAccent : "#72C6BD";
  const theme = room ? themeFor(room.slug, profile?.category, profile?.building?.style) : null;
  const h = hash(room?.slug ?? `${slot.level}:${slot.index}`);
  // reference mix: mostly dark navy panels with white text, some white panels, some brand / light-box
  const styles: SignStyle[] = ["navy", "navy", "navy", "white", "brand", "navy", "white", "lightbox"];
  const style: SignStyle = premium === "sponsored" || slot.anchor ? "brand" : styles[h % styles.length];

  // root at the box corner; `local` holds the unit in its own frame (front = +Z local)
  const root = new THREE.Group();
  root.name = room ? `storefront:${room.slug}` : `storefront:available:${slot.level}:${slot.index}`;
  root.position.set(x0, slot.position.y, z0);
  root.userData = { slug: room?.slug ?? null, slot, premium, claimUrl: !room ? "/pricing" : undefined };
  const local = new THREE.Group();
  if (!alongX) {
    // local (lx, lz) -> world (x0 + lz, z1 - lx): front (lz = D) on world x1, left end (lx = 0) at world z1
    local.rotation.y = Math.PI / 2;
    local.position.set(0, 0, z1 - z0);
  }
  root.add(local);

  const p = new Parts();
  // T-7 textured surfaces (separate merged meshes) when the shared library is in use; else the city material
  const mall = kit.mall;
  const pc = mall ? new Parts() : p; // charcoal cladding: back wall, dividers, roof slab
  const pf = mall ? new Parts() : p; // wood floor
  const pw = mall ? new Parts() : p; // ceiling
  const glass: THREE.BufferGeometry[] = [];
  const sign: THREE.BufferGeometry[] = [];
  const signAnim: THREE.BufferGeometry[] = []; // living sign boards + window screens (shared shader)
  const animate = quality !== "low";
  const art: THREE.BufferGeometry[] = []; // WORLD-axis frame (root), not local
  const zF = D; // facade plane
  const rec = 0.05; // glass recess behind the facade plane
  const pil = Math.min(0.07, W * 0.08); // pilaster width at each side

  /* ---- facade wall around the opening: pilasters + header (dark charcoal) ---- */
  const kitFrame = new THREE.Group(); // Blender kit modules (when loaded), in the local frame
  const clone = (name: string) => (packs ? cloneNode(packs, name, { primary, accent, glass: kit.glass }) : null);
  const mod = moduleFor(W);
  const facadeKit = clone(`storefront__facade_${mod.key}`);
  if (facadeKit) {
    facadeKit.position.set(W / 2, 0, zF);
    facadeKit.scale.set(W / mod.w, Ht / KIT_HT, 1);
    kitFrame.add(facadeKit);
  } else {
    p.box(0, 0, zF - rec, pil, Ht, zF + 0.012, CHARCOAL, MATTE);
    p.box(W - pil, 0, zF - rec, W, Ht, zF + 0.012, CHARCOAL, MATTE);
    p.box(pil, Hg, zF - rec, W - pil, Ht, zF + 0.012, CHARCOAL_2, MATTE);
    p.box(0, Ht, zF - rec - 0.01, W, Ht + 0.015, zF + 0.02, CHARCOAL_2, MATTE); // header cap (cutaway: no roof)
    p.box(pil, Hg - 0.012, zF - rec - 0.004, W - pil, Hg, zF, "#3a3f48", MATTE, emitOf(WARM, KIND.led, 0.55)); // warm soffit light line
  }

  /* ---- interior shell: floor, lining walls (warm, darker like the reference), wall caps, warm light ---- */
  const layout = room ? LAYOUTS[room.slug] : undefined;
  const FLOORS = ["#8a6440", "#2c3038", "#7d766d", "#3a4658"];
  const floorCol = room ? (layout?.floor ?? (theme && theme.floor !== "#e9e4da" && theme.floor !== "#d9dee4" ? theme.floor : FLOORS[h % FLOORS.length])) : "#d6d6d1";
  const lining = room ? (layout?.wall ?? "#5a544e") : "#ece8e0";
  const IW0 = W - pil;
  const glowIn = emitOf("#ffe2b0", KIND.window, 0.22); // interiors glow warm at night (city material: window channel)
  // oak (T-7 floorWood) for the wood-floored stores; brand-coloured floors elsewhere (gym, studios, lounge)
  const woodFloor = !!room && ["b2g-pomodoro", "vestige", "hey-quad", "yiplabs"].includes(room.slug);
  (woodFloor ? pf : p).box(pil * 0.5, 0, 0, W - pil * 0.5, 0.012, zF - rec, floorCol, MATTE, emitOf(mixHex(floorCol, "#ffe2b0", 0.5), KIND.window, 0.3));
  pc.box(0, 0, -0.03, W, Ht, 0, CHARCOAL, MATTE);
  // dividers end exactly on the unit edge: no overlapping / coplanar faces with the neighbour's divider
  pc.box(0, 0, -0.03, pil * 0.5, Ht, zF - rec, CHARCOAL, MATTE);
  pc.box(W - pil * 0.5, 0, -0.03, W, Ht, zF - rec, CHARCOAL, MATTE);
  p.box(pil * 0.5, 0, 0, pil * 0.5 + 0.002, Hg, zF - rec, lining, MATTE, glowIn);
  p.box(W - pil * 0.5 - 0.002, 0, 0, W - pil * 0.5, Hg, zF - rec, mixHex(lining, "#000000", 0.08), MATTE, glowIn);
  p.box(pil * 0.5, 0, 0, W - pil * 0.5, Hg, 0.002, mixHex(lining, "#ffffff", 0.04), MATTE, glowIn);
  // skirting
  p.box(pil * 0.5, 0, 0.002, W - pil * 0.5, 0.025, 0.008, CHARCOAL_2, MATTE);
  // cutaway: no ceiling; dark caps on the wall tops + warm light lines inside
  // CLOSED TOP like the reference: a solid dark charcoal roof flush with the fascia and side walls
  // (top 4 mm below the facade cap so roof and cap never share a plane), ceiling under the glass line
  // with warm emissive light panels on its underside (the store is lit from the ceiling).
  pc.box(0, Hg + 0.006, -0.035, W, Ht - 0.004, zF - rec, CHARCOAL_2, MATTE); // roof slab
  pw.box(pil * 0.5, Hg, 0, W - pil * 0.5, Hg + 0.006, zF - rec, mixHex(lining, "#ffffff", 0.25), MATTE); // ceiling
  {
    const n = Math.max(2, Math.round(IW0 / 0.32));
    for (let i = 0; i < n; i++) {
      const cx = pil * 0.5 + (IW0 * (i + 0.5)) / n;
      for (const fz of [0.3, 0.7]) {
        const cz = (zF - rec) * fz;
        p.box(cx - 0.07, Hg - 0.004, cz - 0.05, cx + 0.07, Hg, cz + 0.05, "#fff6e4", MATTE, emitOf(WARM, KIND.led, 1.5));
      }
    }
  }

  /* ---- shopfront ---- */
  const zG = zF - rec;
  const frontKit = clone(room ? `storefront__glass_${mod.key}` : `storefront__shutter_${mod.key}`);
  if (frontKit) {
    frontKit.position.set(W / 2, 0, zF);
    frontKit.scale.set(W / mod.w, Hg / KIT_HG, 1);
    kitFrame.add(frontKit);
  }
  if (room && !frontKit) {
    const bays = Math.max(2, Math.round((W - 2 * pil) / 0.3));
    for (let i = 0; i <= bays; i++) {
      const x = pil + ((W - 2 * pil) * i) / bays;
      p.box(x - 0.006, 0, zG - 0.01, x + 0.006, Hg, zG + 0.004, MULLION, METAL);
    }
    p.box(pil, 0, zG - 0.01, W - pil, 0.018, zG + 0.006, MULLION, METAL); // sill
    glass.push(quad([pil, 0.018, zG - 0.003], [W - pil, 0.018, zG - 0.003], [W - pil, Hg, zG - 0.003], [pil, Hg, zG - 0.003], UV4));
    // threshold mat (brand) + small entrance display at the left pilaster
    p.box(W / 2 - 0.12, 0, zF - rec, W / 2 + 0.12, 0.004, zF + 0.1, mixHex(primary, "#ffffff", 0.25), MATTE);
    if (quality !== "low") {
      p.box(pil + 0.01, 0, zF + 0.02, pil + 0.07, 0.11, zF + 0.07, CHARCOAL_2, SATIN);
      p.box(pil + 0.012, 0.11, zF + 0.022, pil + 0.068, 0.115, zF + 0.068, primary, SATIN, emitOf(primary, KIND.led, 1.2));
    }
  }
  if (!room && !frontKit) {
    // closed dark shutter (horizontal slats) + small sign
    p.box(pil, 0, zG - 0.01, W - pil, Hg, zG, "#2e333b", METAL);
    for (let y = 0.04; y < Hg - 0.02; y += 0.045) p.box(pil, y, zG, W - pil, y + 0.012, zG + 0.006, "#3a4049", METAL);
  }

  /* ---- interior: the room art as a framed back-wall display + the store's props ---- */
  const zi = zF - rec;
  const IW = W - pil; // usable interior width (pil/2 lining each side)
  const ix = (fx: number) => pil * 0.5 + 0.03 + (IW - 0.06) * fx;
  const iz = (fz: number) => 0.03 + (zi - 0.06) * fz;
  const spill: THREE.BufferGeometry[] = [];
  const pool = (x: number, z: number, r: number, c: string, k = 0.7) => {
    const col = new THREE.Color(c);
    const g = quad([x - r, 0.016, z - r], [x + r, 0.016, z - r], [x + r, 0.016, z + r], [x - r, 0.016, z + r], UV4);
    const cc = new Float32Array(12);
    for (let i = 0; i < 4; i++) cc.set([col.r * k, col.g * k, col.b * k], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(cc, 3));
    spill.push(g);
  };
  if (room) {
    const cell = kit.arts.cell(room.thumbUrl2x || room.artUrl);
    if (cell) {
      const A = Math.min(Hg * 0.78, IW * 0.42);
      const ax = W / 2;
      const ay = Math.max(0.05, (Hg - A) / 2);
      p.box(ax - A / 2 - 0.018, ay - 0.018, 0.002, ax + A / 2 + 0.018, ay + A + 0.018, 0.014, CHARCOAL_2, SATIN); // frame
      p.box(ax - A / 2 - 0.006, ay - 0.006, 0.014, ax + A / 2 + 0.006, ay + A + 0.006, 0.016, "#1a1d22", MATTE); // backing
      p.box(ax - A / 2 - 0.018, ay + A + 0.018, 0.006, ax + A / 2 + 0.018, ay + A + 0.026, 0.03, "#fff6e4", MATTE, emitOf(WARM, KIND.led, 1.4)); // picture light
      art.push(quad([ax - A / 2, ay, 0.018], [ax + A / 2, ay, 0.018], [ax + A / 2, ay + A, 0.018], [ax - A / 2, ay + A, 0.018], [sub(cell, 0, 0), sub(cell, 1, 0), sub(cell, 1, 1), sub(cell, 0, 1)]));
    }
    if (quality !== "low") {
      if (packs && layout) {
        const ks = Math.min(1.8, Math.max(1, Hg / 0.52)); // kit props are sized for a 0.52-high shop
        for (const it of layout.items) {
          const o = clone(it.n);
          if (!o) continue;
          o.position.set(ix(it.fx), 0.014 + (it.y ?? 0) * ks, iz(it.fz));
          o.rotation.y = ((it.rot ?? 0) * Math.PI) / 180;
          o.scale.setScalar((it.s ?? 1) * ks);
          kitFrame.add(o);
        }
        for (const c of layout.code ?? []) addProp(p, c.id, ix(c.fx), 0.014, iz(c.fz), ((c.rot ?? 0) * Math.PI) / 180, primary, accent);
        // brand screens (generic visuals) on the walls
        for (const sc0 of layout.screens ?? []) {
          const sc = { ...sc0, y: sc0.y * ks, w: sc0.w * ks, h: sc0.h * ks };
          const r = kit.signs.screen(`${room.slug}:${sc.kind}`, sc.kind, primary);
          if (sc.wall === "back") {
            const x0s = ix(sc.at) - sc.w / 2;
            p.box(x0s - 0.012, sc.y - 0.012, 0.004, x0s + sc.w + 0.012, sc.y + sc.h + 0.012, 0.016, CHARCOAL_2, SATIN);
            sign.push(face(x0s, sc.y, x0s + sc.w, sc.y + sc.h, 0.018, r));
          } else {
            const xw = sc.wall === "left" ? pil * 0.5 + 0.004 : W - pil * 0.5 - 0.004;
            const zc = iz(sc.at);
            const d = sc.wall === "left" ? 1 : -1;
            p.box(xw - (d < 0 ? 0.012 : 0), sc.y - 0.012, zc - sc.w / 2 - 0.012, xw + (d > 0 ? 0.012 : 0), sc.y + sc.h + 0.012, zc + sc.w / 2 + 0.012, CHARCOAL_2, SATIN);
            const xs = xw + d * 0.014;
            const z0s = zc + (d > 0 ? sc.w / 2 : -sc.w / 2);
            const z1s = zc - (d > 0 ? sc.w / 2 : -sc.w / 2);
            sign.push(quad([xs, sc.y, z0s], [xs, sc.y, z1s], [xs, sc.y + sc.h, z1s], [xs, sc.y + sc.h, z0s], [sub(r, 0, 0), sub(r, 1, 0), sub(r, 1, 1), sub(r, 0, 1)]));
          }
        }
      } else if (theme) {
        // code-built props until the kit loads (or for rooms without a dressed layout)
        const pool2 = [...theme.props, "plant", "wallShelf", "displayTable", "plant"];
        const cols = Math.max(2, Math.min(3, Math.floor((W - 2 * pil) / 0.26)));
        let k = 0;
        for (let r = 0; r < 2; r++)
          for (let c = 0; c < cols; c++) {
            addProp(p, pool2[k % pool2.length], pil + ((W - 2 * pil) * (c + 0.5)) / cols + (r ? 0.05 : 0), 0.014, zF * (r ? 0.42 : 0.72), 0, primary, accent);
            k++;
          }
      }
      // warm light pools on the floor
      for (const fx of IW > 1.2 ? [0.25, 0.5, 0.75] : [0.3, 0.7]) pool(ix(fx), iz(0.55), Math.min(0.28, IW * 0.18), "#ffcf8a", 0.32);
    }
  } else {
    // UNOWNED store: closed (full-height roller shutter from the kit); nothing of the interior shows
  }

  /* ---- growth: mezzanine (tier ≥ 3) ---- */
  const grow = new Parts();
  if (room && tier >= 3) {
    const my = Hg * 0.56;
    grow.box(pil * 0.5, my, 0, W - pil * 0.5, my + 0.02, zF * 0.42, "#eceae5", MATTE);
    grow.box(pil * 0.5, my + 0.02, zF * 0.42 - 0.004, W - pil * 0.5, my + 0.07, zF * 0.42, "#bfe2ea", [0.1, 0.2]);
    grow.box(pil * 0.5, my + 0.07, zF * 0.42 - 0.006, W - pil * 0.5, my + 0.076, zF * 0.42 + 0.002, primary, SATIN, emitOf(primary, KIND.led, 1.2));
  }

  /* ---- fascia sign on the dark header, extra signage ---- */
  let topY = slot.position.y + Ht + 0.02;
  const shGuess = Math.min(fasciaH * 0.88 * (tier >= 2 ? 1.08 : 1), Ht - Hg - 0.02);
  const sw = Math.min(W - 2 * pil - 0.04, shGuess * 6.4 * 1.12); // keep the fascia texture's aspect on wide units
  const shRaw = fasciaH * 0.88 * (tier >= 2 ? 1.08 : 1);
  const sh = Math.min(shRaw, Ht - Hg - 0.02);
  const sy0 = Hg + (Ht - Hg - sh) / 2;
  const zS = zF + 0.028; // in front of the kit facade's sign frame
  if (room && profile) {
    const s = kit.signs.sign({ key: room.slug, name: profile.name, primary, accent, logo: profile.brand?.logo ?? null, style });
    // sign box (slight depth) + face
    p.box(W / 2 - sw / 2 - 0.006, sy0 - 0.006, zF + 0.004, W / 2 + sw / 2 + 0.006, sy0 + sh + 0.006, zS - 0.001, style === "white" ? "#d8dadc" : CHARCOAL_2, SATIN, style === "lightbox" ? emitOf(mixHex(primary, "#ffffff", 0.5), KIND.led, 0.8) : undefined);
    if (animate) {
      // living ad board: logo + name -> tagline (LED ticker when long) -> call to action / dated metric
      const m = profile.metric;
      const cta = m ? `${m.value} ${m.label}` : `${profile.cta.label} →`;
      const st = kit.signs.animated({ key: room.slug, name: profile.name, primary, accent, logo: profile.brand?.logo ?? null, style }, profile.tagline, cta, room.thumbUrl2x || room.artUrl);
      const phase = (h % 997) / 997;
      signAnim.push(animQuad(W / 2 - sw / 2, sy0, W / 2 + sw / 2, sy0 + sh, zS, [s.fascia(), st.b, st.c], { phase, ticker: st.tickB }));
      // a small display inside the window, facing out: room art -> logo + name -> call to action
      const ww = Math.min(0.34, (W - 2 * pil) * 0.24);
      const wh = ww * (120 / 192);
      const wx = W - pil - 0.06 - ww / 2;
      const wy = Hg * 0.3;
      const wz = zF - rec - 0.07;
      p.box(wx - ww / 2 - 0.012, wy - 0.012, wz - 0.02, wx + ww / 2 + 0.012, wy + wh + 0.012, wz - 0.002, "#14171c", SATIN);
      p.box(wx - 0.008, 0, wz - 0.02, wx + 0.008, wy, wz - 0.01, "#2a2f37", METAL);
      signAnim.push(animQuad(wx - ww / 2, wy, wx + ww / 2, wy + wh, wz, [st.slides[0], st.slides[1], st.slides[2]], { phase: (phase + 0.37) % 1, slideshow: true }));
    } else sign.push(face(W / 2 - sw / 2, sy0, W / 2 + sw / 2, sy0 + sh, zS, s.fascia()));
    if (premium || slot.anchor) {
      const ge = emitOf(GOLD, KIND.led, 1.0);
      p.box(W / 2 - sw / 2 - 0.016, sy0 - 0.016, zF + 0.004, W / 2 + sw / 2 + 0.016, sy0 - 0.006, zS + 0.002, GOLD, METAL, ge);
      p.box(W / 2 - sw / 2 - 0.016, sy0 + sh + 0.006, zF + 0.004, W / 2 + sw / 2 + 0.016, sy0 + sh + 0.016, zS + 0.002, GOLD, METAL, ge);
      p.box(W / 2 - sw / 2 - 0.016, sy0 - 0.016, zF + 0.004, W / 2 - sw / 2 - 0.006, sy0 + sh + 0.016, zS + 0.002, GOLD, METAL, ge);
      p.box(W / 2 + sw / 2 + 0.006, sy0 - 0.016, zF + 0.004, W / 2 + sw / 2 + 0.016, sy0 + sh + 0.016, zS + 0.002, GOLD, METAL, ge);
    }
    if (premium === "sponsored") {
      const b = kit.signs.badge("SPONSORED", GOLD, "#10151D");
      const bw = Math.min(0.22, sw * 0.3);
      sign.push(face(W / 2 + sw / 2 - bw, sy0 + sh + 0.02, W / 2 + sw / 2, sy0 + sh + 0.02 + bw * (48 / 256), zS + 0.002, b()));
      topY = Math.max(topY, slot.position.y + sy0 + sh + 0.03 + bw * (48 / 256));
    }
    // poster / screen on the right pilaster
    if (quality !== "low" && pil >= 0.05) {
      const ph = Hg * 0.42;
      p.box(W - pil + 0.008, Hg * 0.3, zF + 0.012, W - 0.008, Hg * 0.3 + ph, zF + 0.016, h % 2 ? accent : primary, SATIN, emitOf(h % 2 ? accent : primary, KIND.led, 0.7));
    }
    // projecting sign (some units, like the reference's CLINIC): the corner face reads straight on
    if ((h >> 3) % 3 === 0 || slot.anchor) {
      const r = s.corner();
      const cs = Math.min(0.17, W * 0.2);
      const cx = W - pil / 2;
      const cy = Hg - cs - 0.04;
      p.box(cx - 0.004, cy + cs, zF, cx + 0.004, cy + cs + 0.01, zF + 0.05 + cs, MULLION, METAL);
      sign.push(quad([cx + 0.003, cy, zF + 0.05], [cx + 0.003, cy, zF + 0.05 + cs], [cx + 0.003, cy + cs, zF + 0.05 + cs], [cx + 0.003, cy + cs, zF + 0.05], [sub(r, 0, 0), sub(r, 1, 0), sub(r, 1, 1), sub(r, 0, 1)]));
      sign.push(quad([cx - 0.003, cy, zF + 0.05 + cs], [cx - 0.003, cy, zF + 0.05], [cx - 0.003, cy + cs, zF + 0.05], [cx - 0.003, cy + cs, zF + 0.05 + cs], [sub(r, 0, 0), sub(r, 1, 0), sub(r, 1, 1), sub(r, 0, 1)]));
    }
    if (tier >= 4) {
      // lit crown sign standing on top of the facade
      const ch = sh * 1.1;
      grow.box(W / 2 - sw / 2 - 0.01, Ht + 0.02, zF - 0.03, W / 2 + sw / 2 + 0.01, Ht + 0.04 + ch, zF - 0.005, CHARCOAL_2, SATIN);
      grow.box(W / 2 - sw / 2 - 0.01, Ht + 0.04 + ch, zF - 0.03, W / 2 + sw / 2 + 0.01, Ht + 0.05 + ch, zF, primary, SATIN, emitOf(primary, KIND.led, 1.6));
      sign.push(face(W / 2 - sw / 2, Ht + 0.03, W / 2 + sw / 2, Ht + 0.03 + ch, zF - 0.004, s.fascia()));
      topY = slot.position.y + Ht + 0.06 + ch;
    }
  } else {
    // small plate on the dark header: AVAILABLE (premium: gold PREMIUM SPOT AVAILABLE + gold frame)
    const b = kit.signs.badge(premium ? "PREMIUM SPOT AVAILABLE" : "AVAILABLE", premium ? GOLD : "#F4F1E9", premium ? "#10151D" : "#262A31");
    const ph = Math.min(sh * 0.42, 0.11);
    const pw = ph * (256 / 48);
    const py0 = sy0 + (sh - ph) / 2;
    // softly lit plate: a warm light line under it + a glowing edge
    p.box(W / 2 - pw / 2 - 0.008, py0 - 0.008, zF + 0.004, W / 2 + pw / 2 + 0.008, py0 + ph + 0.008, zS - 0.001, premium ? GOLD : "#d9dcdf", METAL, emitOf(premium ? GOLD : "#fff3d8", KIND.led, premium ? 0.9 : 0.6));
    p.box(W / 2 - pw / 2, py0 - 0.02, zF + 0.004, W / 2 + pw / 2, py0 - 0.014, zS + 0.004, "#fff6e4", MATTE, emitOf(WARM, KIND.led, 1.2));
    sign.push(face(W / 2 - pw / 2, py0, W / 2 + pw / 2, py0 + ph, zS, b()));
  }

  /* ---- the DOOR (click target for the store view -> inside): glowing outline + an invisible hit box ---- */
  const doorW = Math.min(0.42, (W - 2 * pil) * 0.3);
  const doorH = Hg * 0.82;
  const door = new THREE.Group();
  door.name = "door";
  let enterPlate: THREE.Mesh | null = null;
  const enterMat = new THREE.MeshBasicMaterial({ map: kit.signs.texture, transparent: true, opacity: 0.0, toneMapped: false, depthWrite: false });
  const doorMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(room ? primary : "#F4F1E9").multiplyScalar(0.6), toneMapped: false, transparent: true, opacity: 0.85 });
  let doorGlow: THREE.Mesh | null = null;
  if (room) {
    const zD = zF - rec + 0.012;
    const t = 0.012;
    // the resting outline is part of the (batched) shell; the hover / pulse glow is one small overlay
    // mesh drawn only while it is lit (no draw calls for doors at rest)
    const bars: THREE.BufferGeometry[] = [];
    const bar = (x0b: number, y0b: number, x1b: number, y1b: number, z0: number, z1: number) => {
      p.box(x0b, y0b, z0, x1b, y1b, z1, primary, MATTE, emitOf(primary, KIND.led, 0.6));
      const g = new THREE.BoxGeometry(x1b - x0b + 0.004, y1b - y0b + 0.004, z1 - z0 + 0.004);
      g.translate((x0b + x1b) / 2, (y0b + y1b) / 2, (z0 + z1) / 2);
      bars.push(g);
    };
    bar(W / 2 - doorW / 2 - t, 0.02, W / 2 - doorW / 2, doorH, zD - 0.003, zD + 0.003);
    bar(W / 2 + doorW / 2, 0.02, W / 2 + doorW / 2 + t, doorH, zD - 0.003, zD + 0.003);
    bar(W / 2 - doorW / 2 - t, doorH, W / 2 + doorW / 2 + t, doorH + t, zD - 0.003, zD + 0.003);
    // threshold light strip
    bar(W / 2 - doorW / 2 - 0.02, 0, W / 2 + doorW / 2 + 0.02, 0.006, zF + 0.005, zF + 0.055);
    doorGlow = new THREE.Mesh(mergeGeometries(bars, false), doorMat);
    for (const g of bars) g.dispose();
    doorGlow.name = "door-glow";
    doorGlow.visible = false;
    doorGlow.userData.door = true;
    door.add(doorGlow);
    if (room) {
      const r = kit.signs.badge("ENTER", "#10151D", "#F4F1E9");
      const pw = Math.min(doorW * 0.95, 0.26);
      const ph = pw * (48 / 256);
      const pg = new THREE.PlaneGeometry(pw, ph);
      const uv = pg.getAttribute("uv") as THREE.BufferAttribute;
      const rr = r();
      for (let i = 0; i < uv.count; i++) uv.setXY(i, rr[0] + uv.getX(i) * (rr[2] - rr[0]), rr[1] + uv.getY(i) * (rr[3] - rr[1]));
      pg.translate(W / 2, doorH * 0.62, zF + 0.035); // in front of the glazing, at eye height on the door
      enterPlate = new THREE.Mesh(pg, enterMat);
      enterPlate.name = "door-enter";
      enterPlate.visible = false; // shown with the hover / pulse glow only
      enterPlate.userData.door = true;
      door.add(enterPlate);
    }
    const hitG = new THREE.BoxGeometry(doorW + 0.06, doorH + 0.04, 0.08);
    hitG.translate(W / 2, doorH / 2, zF - rec + 0.04);
    const hit = new THREE.Mesh(hitG, new THREE.MeshBasicMaterial({ visible: false }));
    hit.name = "door-hit";
    hit.userData.door = true;
    hit.userData.slug = room?.slug ?? null;
    door.add(hit);
  }
  if (room) local.add(door); // closed (unowned) stores have no door to enter
  let doorHover = 0;
  let doorTarget = 0;
  let pulse = false;

  /* ---- assemble: one mesh per shared material ---- */
  const meshes: THREE.Mesh[] = [];
  const add = (geo: THREE.BufferGeometry | null, mat: THREE.Material, name: string, parent: THREE.Object3D) => {
    if (!geo) return null;
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = false; // static: baked AO + lit interiors, no real-time shadow casting (render rules)
    m.receiveShadow = true;
    m.userData.slug = room?.slug ?? null;
    parent.add(m);
    meshes.push(m);
    return m;
  };
  // world-unit UVs for T-7's textures (local geometry -> world via the unit's frame)
  root.updateMatrixWorld(true);
  const toWorld = local.matrixWorld.clone();
  const texd = (g: THREE.BufferGeometry | null) => (g ? boxUV(g, { matrix: toWorld }) : null);
  add(p.build(), kit.city, "shell", local);
  if (mall) {
    if (!pc.empty) add(texd(pc.build()), mall.wallCladding, "tex-cladding", local);
    if (!pf.empty) add(texd(pf.build()), mall.floorWood, "tex-floor", local);
    if (!pw.empty) add(texd(pw.build()), mall.ceilingWhite, "tex-ceiling", local);
  }
  if (kitFrame.children.length && packs) {
    // flatten every kit clone into 3 shared-material meshes (solid with baked AO, glow, glass)
    local.add(kitFrame);
    const f = flatten(kitFrame, local, { primary, accent }, !!mall);
    local.remove(kitFrame);
    const fm = flatMaterials(packs);
    add(merged(f.solid), fm.solid, "kit-solid", local);
    if (mall) for (const [key, geos] of Object.entries(f.tex)) add(texd(merged(geos)), mall[key as "wallCladding"], `tex-${key}`, local);
    add(merged(f.glow), fm.glow, "kit-glow", local);
    glass.push(...f.glass);
  }
  const spillMesh = add(merged(spill), kit.spill, "light-pools", local);
  if (spillMesh) spillMesh.renderOrder = 3;
  const growMesh = grow.empty ? null : add(grow.build(), kit.city, "growth", local);
  add(merged(art), kit.art, "interior", local);
  add(merged(glass), mall ? mall.glass : kit.glass, "glass", local);
  add(merged(sign), kit.sign, "signs", local);
  const animMesh = add(merged(signAnim), kit.signAnim, "signs-animated", local);
  if (animMesh) kit.motion.start(); // the shared clock runs in kit.batch's per-frame hook

  /* ---- growth animation ---- */
  const slug = room?.slug;
  const prev = slug ? lastTier.get(slug) : undefined;
  if (slug) lastTier.set(slug, tier);
  let growT = slug && prev !== undefined && tier > prev ? 0 : 1;
  const signMesh = meshes.find((m) => m.name === "signs");
  if (growT === 0 && growMesh) growMesh.scale.y = 0.001;

  // per-frame animation (door glow / pulse, tier growth): driven by the shell mesh's onBeforeRender, so it
  // runs whenever the mall renders, whether or not the host calls update(); idempotent within a frame
  let lastNow = 0;
  const step = (dt: number, t?: number) => {
    // door outline: eases to full glow on hover; gentle pulse when asked (touch devices)
    const target = Math.max(doorTarget, pulse ? 0.5 + 0.5 * Math.sin((t ?? 0) * 3) : 0);
    if (Math.abs(doorHover - target) > 0.01 || pulse) {
      doorHover += (target - doorHover) * (1 - Math.exp(-10 * dt)); // frame-rate independent
      doorMat.color.set(room ? primary : "#F4F1E9").multiplyScalar(0.6 + 1.4 * doorHover);
      enterMat.opacity = Math.min(1, doorHover * 1.2);
      if (enterPlate) enterPlate.visible = doorHover > 0.02;
      if (doorGlow) doorGlow.visible = doorHover > 0.02;
      root.userData.animating = true;
      if (!pulse && Math.abs(doorHover - target) <= 0.01) {
        doorHover = target;
        if (enterPlate) enterPlate.visible = doorHover > 0.02;
        if (doorGlow) doorGlow.visible = doorHover > 0.02;
        root.userData.animating = false;
        kit.batch.active.delete(tick);
      }
      if (growT >= 1) return;
    }
    if (growT >= 1) {
      root.userData.animating = false;
      kit.batch.active.delete(tick);
      return;
    }
    growT = Math.min(1, growT + dt / 0.9);
    const k = easeOutBack(growT);
    if (growMesh) growMesh.scale.y = Math.max(0.001, k);
    if (signMesh) {
      const pulse = 1 + 0.08 * Math.sin(growT * Math.PI);
      signMesh.scale.set(pulse, pulse, 1);
    }
    root.userData.animating = growT < 1;
    if (growT >= 1) kit.batch.touch(); // settled: merge into the mall batch
  };
  const tick = () => {
    const now = performance.now();
    if (now - lastNow < 1) return;
    const dt = lastNow ? Math.min(0.05, (now - lastNow) / 1000) : 0;
    lastNow = now;
    step(dt, now / 1000);
  };
  // until the store is merged into the mall batch its own meshes draw; they report in (once per frame)
  const own = (r: THREE.WebGLRenderer, sc: THREE.Object3D) => {
    kit.batch.seen(local);
    kit.batch.beforeRender(r, sc);
    tick();
  };
  for (const m of meshes) m.onBeforeRender = own;
  kit.batch.register(local, meshes, () => growT >= 1);
  if (growT < 1) kit.batch.active.add(tick);

  const doorApi = {
    /** the door group (local frame); meshes with userData.door = true are the click target */
    object: door,
    /** world position of the door centre (camera fly-in / push-in target) */
    /** door centre on the glass line, world space (fresh matrices: safe before the first render) */
    anchor: () => {
      local.updateWorldMatrix(true, false);
      return local.localToWorld(new THREE.Vector3(W / 2, doorH / 2, zF - rec));
    },
    /** facing direction of the shopfront in world space */
    /** outward normal of the shopfront = the slot's facing */
    normal: () => (alongX ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0)),
    setHover(on: boolean) {
      doorTarget = on ? 1 : 0;
      root.userData.animating = true;
      kit.batch.active.add(tick);
      kit.onChange();
    },
    setPulse(on: boolean) {
      pulse = on;
      root.userData.animating = true;
      kit.batch.active.add(tick);
      kit.onChange();
    },
  };
  root.userData.door = doorApi;
  return {
    object: root,
    topY,
    door: doorApi,
    pickables: room ? [...meshes, ...door.children] : meshes,
    update() {
      tick();
    },
    setDaylight(d: number) {
      kit.setDaylight(d);
    },
    dispose() {
      kit.batch.unregister(local);
      kit.batch.active.delete(tick);
      for (const m of meshes) if (!m.userData.kitShared) m.geometry.dispose();
      door.traverse((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.dispose());
      doorMat.dispose();
      enterMat.dispose();
    },
  };
}

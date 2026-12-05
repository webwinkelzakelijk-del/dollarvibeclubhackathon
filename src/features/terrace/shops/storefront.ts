import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { emitOf, KIND, mixHex, Parts, type PBR } from "@/features/city3d/parts";
import { storefrontHeight, TERRACE, type StorefrontInput, type StorefrontOutput } from "@/lib/terraces";
import type { Rect, SignStyle } from "./atlases";
import type { StorefrontKit } from "./kit";
import { addProp } from "./props";
import { themeFor } from "./theme";
import { cloneNode, flatMaterials, flatten, loadedPacks, loadPacks, moduleFor, type Packs } from "./glb";
import { LAYOUTS } from "./layouts";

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
const ART_H = TERRACE.unitHeight;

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
function tmpl(u: number, v: number, yn: number): [number, number] {
  return [(256 + (u - v) * 256) / 512, 1 - (256 + (u + v) * 128 - yn * 256) / 512];
}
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
export function renderStorefront(kit: StorefrontKit, input: StorefrontInput): StorefrontOutput {
  const packs = loadedPacks();
  if (packs) return build(kit, input, packs);
  const out = build(kit, input, null);
  const root = out.object as THREE.Object3D;
  let current = out;
  let dead = false;
  void loadPacks().then((p) => {
    if (!p || dead) return;
    const next = build(kit, input, p);
    const nroot = next.object as THREE.Object3D;
    current.dispose();
    root.clear();
    for (const c of [...nroot.children]) root.add(c);
    root.userData = nroot.userData;
    current = next;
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
    update: (dt, t) => current.update?.(dt, t),
    setDaylight: (d) => current.setDaylight?.(d),
    dispose() {
      dead = true;
      current.dispose();
    },
  };
}

function build(kit: StorefrontKit, input: StorefrontInput, packs: Packs | null): StorefrontOutput {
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
  const glass: THREE.BufferGeometry[] = [];
  const sign: THREE.BufferGeometry[] = [];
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
    facadeKit.scale.x = W / mod.w;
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
  p.box(pil * 0.5, 0, 0, W - pil * 0.5, 0.012, zF - rec, floorCol, MATTE);
  p.box(0, 0, -0.03, W, Ht, 0, CHARCOAL, MATTE);
  p.box(-0.01, 0, -0.03, pil * 0.5, Ht, zF - rec, CHARCOAL, MATTE);
  p.box(W - pil * 0.5, 0, -0.03, W + 0.01, Ht, zF - rec, CHARCOAL, MATTE);
  p.box(pil * 0.5, 0, 0, pil * 0.5 + 0.002, Ht - 0.016, zF - rec, lining, MATTE);
  p.box(W - pil * 0.5 - 0.002, 0, 0, W - pil * 0.5, Ht - 0.016, zF - rec, mixHex(lining, "#000000", 0.08), MATTE);
  p.box(pil * 0.5, 0, 0, W - pil * 0.5, Ht - 0.016, 0.002, mixHex(lining, "#ffffff", 0.04), MATTE);
  // skirting
  p.box(pil * 0.5, 0, 0.002, W - pil * 0.5, 0.025, 0.008, CHARCOAL_2, MATTE);
  // cutaway: no ceiling; dark caps on the wall tops + warm light lines inside
  p.box(-0.012, Ht, -0.035, W + 0.012, Ht + 0.015, 0.004, CHARCOAL_2, MATTE);
  p.box(-0.012, Ht, -0.035, pil * 0.5 + 0.004, Ht + 0.015, zF - rec, CHARCOAL_2, MATTE);
  p.box(W - pil * 0.5 - 0.004, Ht, -0.035, W + 0.012, Ht + 0.015, zF - rec, CHARCOAL_2, MATTE);
  p.box(0.01, Ht - 0.03, 0.004, W - 0.01, Ht - 0.018, 0.012, "#fff6e4", MATTE, emitOf(WARM, KIND.led, 1.2));
  p.box(pil * 0.5, Ht - 0.03, 0.01, pil * 0.5 + 0.008, Ht - 0.018, zF - rec, "#fff6e4", MATTE, emitOf(WARM, KIND.led, 1.2));
  p.box(W - pil * 0.5 - 0.008, Ht - 0.03, 0.01, W - pil * 0.5, Ht - 0.018, zF - rec, "#fff6e4", MATTE, emitOf(WARM, KIND.led, 1.2));

  /* ---- shopfront ---- */
  const zG = zF - rec;
  const frontKit = clone(`storefront__glass_${mod.key}`);
  if (frontKit) {
    frontKit.position.set(W / 2, 0, zF);
    frontKit.scale.x = W / mod.w;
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
        for (const it of layout.items) {
          const o = clone(it.n);
          if (!o) continue;
          o.position.set(ix(it.fx), 0.014 + (it.y ?? 0), iz(it.fz));
          o.rotation.y = ((it.rot ?? 0) * Math.PI) / 180;
          o.scale.setScalar(it.s ?? 1);
          kitFrame.add(o);
        }
        for (const c of layout.code ?? []) addProp(p, c.id, ix(c.fx), 0.014, iz(c.fz), ((c.rot ?? 0) * Math.PI) / 180, primary, accent);
        // brand screens (generic visuals) on the walls
        for (const sc of layout.screens ?? []) {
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
    // EMPTY store, ready to rent: bare clean floor, light walls, spotlights on a track, warm pools
    const t = clone("interior__track_lights");
    if (t) {
      t.position.set(W / 2, Ht - 0.04, 0.03);
      t.scale.x = (IW - 0.1) / 0.4;
      kitFrame.add(t);
    } else p.box(pil, Ht - 0.05, 0.01, W - pil, Ht - 0.04, 0.03, "#1d2026", METAL);
    if (quality !== "low") for (const fx of IW > 1.2 ? [0.2, 0.5, 0.8] : [0.3, 0.7]) pool(ix(fx), iz(0.35), Math.min(0.26, IW * 0.17), "#fff0d8", 0.38);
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
  const zS = zF + 0.014;
  if (room && profile) {
    const s = kit.signs.sign({ key: room.slug, name: profile.name, primary, accent, logo: profile.brand?.logo ?? null, style });
    // sign box (slight depth) + face
    p.box(W / 2 - sw / 2 - 0.006, sy0 - 0.006, zF + 0.004, W / 2 + sw / 2 + 0.006, sy0 + sh + 0.006, zS - 0.001, style === "white" ? "#d8dadc" : CHARCOAL_2, SATIN, style === "lightbox" ? emitOf(mixHex(primary, "#ffffff", 0.5), KIND.led, 0.8) : undefined);
    sign.push(face(W / 2 - sw / 2, sy0, W / 2 + sw / 2, sy0 + sh, zS, s.fascia()));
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
    // sign panel reading AVAILABLE (premium: gold frame + PREMIUM SPOT AVAILABLE), same size as a brand sign
    const b = kit.signs.badge(premium ? "PREMIUM SPOT AVAILABLE" : "AVAILABLE", premium ? "#141a24" : "#141a24", premium ? GOLD : "#F4F1E9");
    const bw = Math.min(sw, sh * (256 / 48));
    p.box(W / 2 - bw / 2 - 0.006, sy0 - 0.006, zF + 0.004, W / 2 + bw / 2 + 0.006, sy0 + sh + 0.006, zS - 0.001, CHARCOAL_2, SATIN);
    sign.push(face(W / 2 - bw / 2, sy0, W / 2 + bw / 2, sy0 + sh, zS, b()));
    if (premium) {
      const ge = emitOf(GOLD, KIND.led, 1.0);
      p.box(W / 2 - bw / 2 - 0.016, sy0 - 0.016, zF + 0.004, W / 2 + bw / 2 + 0.016, sy0 - 0.006, zS + 0.002, GOLD, METAL, ge);
      p.box(W / 2 - bw / 2 - 0.016, sy0 + sh + 0.006, zF + 0.004, W / 2 + bw / 2 + 0.016, sy0 + sh + 0.016, zS + 0.002, GOLD, METAL, ge);
      p.box(W / 2 - bw / 2 - 0.016, sy0 - 0.016, zF + 0.004, W / 2 - bw / 2 - 0.006, sy0 + sh + 0.016, zS + 0.002, GOLD, METAL, ge);
      p.box(W / 2 + bw / 2 + 0.006, sy0 - 0.016, zF + 0.004, W / 2 + bw / 2 + 0.016, sy0 + sh + 0.016, zS + 0.002, GOLD, METAL, ge);
    }
  }

  /* ---- assemble: one mesh per shared material ---- */
  const meshes: THREE.Mesh[] = [];
  const add = (geo: THREE.BufferGeometry | null, mat: THREE.Material, name: string, parent: THREE.Object3D, shadow = true) => {
    if (!geo) return null;
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = shadow && quality !== "low";
    m.receiveShadow = true;
    m.userData.slug = room?.slug ?? null;
    parent.add(m);
    meshes.push(m);
    return m;
  };
  add(p.build(), kit.city, "shell", local);
  if (kitFrame.children.length && packs) {
    // flatten every kit clone into 3 shared-material meshes (solid with baked AO, glow, glass)
    local.add(kitFrame);
    const f = flatten(kitFrame, local, { primary, accent });
    local.remove(kitFrame);
    const fm = flatMaterials(packs);
    add(merged(f.solid), fm.solid, "kit-solid", local);
    add(merged(f.glow), fm.glow, "kit-glow", local, false);
    glass.push(...f.glass);
  }
  const spillMesh = add(merged(spill), kit.spill, "light-pools", local, false);
  if (spillMesh) spillMesh.renderOrder = 3;
  const growMesh = grow.empty ? null : add(grow.build(), kit.city, "growth", local);
  add(merged(art), kit.art, "interior", local, false);
  add(merged(glass), kit.glass, "glass", local, false);
  add(merged(sign), kit.sign, "signs", local, false);

  /* ---- growth animation ---- */
  const slug = room?.slug;
  const prev = slug ? lastTier.get(slug) : undefined;
  if (slug) lastTier.set(slug, tier);
  let growT = slug && prev !== undefined && tier > prev ? 0 : 1;
  const signMesh = meshes.find((m) => m.name === "signs");
  if (growT === 0 && growMesh) growMesh.scale.y = 0.001;

  return {
    object: root,
    topY,
    pickables: meshes,
    update(dt: number) {
      if (growT >= 1) {
        root.userData.animating = false;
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
    },
    setDaylight(d: number) {
      kit.setDaylight(d);
    },
    dispose() {
      for (const m of meshes) if (!m.userData.kitShared) m.geometry.dispose();
    },
  };
}

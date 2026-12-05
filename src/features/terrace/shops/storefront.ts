import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { emitOf, KIND, mixHex, Parts, type PBR } from "@/features/city3d/parts";
import { storefrontHeight, TERRACE, type StorefrontInput, type StorefrontOutput } from "@/lib/terraces";
import type { Rect, SignStyle } from "./atlases";
import type { StorefrontKit } from "./kit";
import { addProp } from "./props";
import { themeFor } from "./theme";
import { cloneNode, loadedPacks, loadPacks, moduleFor, type Packs } from "./glb";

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

  /* ---- interior shell: floor, side walls, ceiling, bright warm light ---- */
  // per-shop interior floor (reference: blue, wood, white, grey, red); seed brands keep their tone
  const FLOORS = ["#2f5fb3", "#b68d4d", "#eeeeea", "#8d949c", "#9b2f38", "#3c7d5a"];
  const floorCol = theme ? (theme.floor === "#e9e4da" || theme.floor === "#d9dee4" ? FLOORS[h % FLOORS.length] : theme.floor) : "#5b626c";
  p.box(pil * 0.5, 0, 0, W - pil * 0.5, 0.012, zF - rec, room ? floorCol : "#3a3f48", MATTE);
  // dark charcoal structure (back wall + dividers) like the reference; lit shops get a light lining inside
  p.box(0, 0, -0.03, W, Ht, 0, CHARCOAL, MATTE);
  p.box(-0.01, 0, -0.03, pil * 0.5, Ht, zF - rec, CHARCOAL, MATTE);
  p.box(W - pil * 0.5, 0, -0.03, W + 0.01, Ht, zF - rec, CHARCOAL, MATTE);
  if (room) {
    p.box(pil * 0.5, 0, 0, pil * 0.5 + 0.002, Ht - 0.016, zF - rec, "#f6f3ee", MATTE);
    p.box(W - pil * 0.5 - 0.002, 0, 0, W - pil * 0.5, Ht - 0.016, zF - rec, "#ebe6de", MATTE);
    p.box(pil * 0.5, 0, 0, W - pil * 0.5, Ht - 0.016, 0.002, "#f3efe8", MATTE);
  }
  // cutaway: no ceiling; dark caps on the wall tops (like the reference) + warm light lines inside
  p.box(-0.012, Ht, -0.035, W + 0.012, Ht + 0.015, 0.004, CHARCOAL_2, MATTE);
  p.box(-0.012, Ht, -0.035, pil * 0.5 + 0.004, Ht + 0.015, zF - rec, CHARCOAL_2, MATTE);
  p.box(W - pil * 0.5 - 0.004, Ht, -0.035, W + 0.012, Ht + 0.015, zF - rec, CHARCOAL_2, MATTE);
  if (room) {
    p.box(0.01, Ht - 0.03, 0.004, W - 0.01, Ht - 0.018, 0.012, "#fff6e4", MATTE, emitOf(WARM, KIND.led, 1.2));
    p.box(pil * 0.5, Ht - 0.03, 0.01, pil * 0.5 + 0.008, Ht - 0.018, zF - rec, "#fff6e4", MATTE, emitOf(WARM, KIND.led, 1.2));
  }

  /* ---- shopfront ---- */
  const zG = zF - rec;
  const frontKit = clone(room ? `storefront__glass_${mod.key}` : `storefront__shutter_${mod.key}`);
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

  /* ---- interior: room art (world axes) + props ---- */
  if (room) {
    const cell = kit.arts.cell(room.thumbUrl2x || room.artUrl);
    if (cell) {
      const T = (u: number, v: number, yn: number) => sub(cell, ...tmpl(u, v, yn));
      const BW = x1 - x0;
      const BD = z1 - z0;
      const wh = Math.min(Hg, ART_H);
      const yn = wh / ART_H;
      // floor (behind the glass line), back wall at world z0 (normal +Z), side wall at world x0 (normal +X)
      const zg = alongX ? BD - rec - 0.01 : BD;
      const xg = alongX ? BW : BW - rec - 0.01;
      // far planes: world x0 and world z0; offset past the divider / back wall boxes (depends on facing)
      const ox = alongX ? pil * 0.5 + 0.003 : 0.004;
      const oz = alongX ? 0.004 : pil * 0.5 + 0.003;
      art.push(quad([ox, 0.014, oz], [ox, 0.014, zg], [xg, 0.014, zg], [xg, 0.014, oz], [T(0, 0, 0), T(0, zg / BD, 0), T(xg / BW, zg / BD, 0), T(xg / BW, 0, 0)]));
      art.push(quad([ox, 0.012, oz], [xg, 0.012, oz], [xg, wh, oz], [ox, wh, oz], [T(0, 0, 0), T(xg / BW, 0, 0), T(xg / BW, 0, yn), T(0, 0, yn)]));
      art.push(quad([ox, 0.012, zg], [ox, 0.012, oz], [ox, wh, oz], [ox, wh, zg], [T(0, zg / BD, 0), T(0, 0, 0), T(0, 0, yn), T(0, zg / BD, yn)]));
    }
    if (theme && quality !== "low" && packs && theme.kind === "shop") {
      // retail, arranged like the reference: shelving along one side wall, clothing racks along the
      // other, a display table in the middle, mannequins by the glass, a counter at the back, a plant
      const K = Math.min(1.25, Math.max(0.8, W * 0.7)); // props scale with the unit (anchors are wider)
      const put = (name: string, x: number, z: number, rot: number) => {
        const o = clone(name);
        if (!o) return;
        o.position.set(x, 0.014, z);
        o.rotation.y = rot;
        o.scale.setScalar(K);
        kitFrame.add(o);
      };
      const zi = zF - rec;
      const wide = W > 1.3;
      for (const f of wide ? [0.3, 0.68] : [0.45]) put("interior__wall_shelf", pil * 0.5 + 0.04, zi * f, Math.PI / 2);
      for (const f of wide ? [0.3, 0.68] : [0.4]) put("interior__clothes_rack", W - pil * 0.5 - 0.09, zi * f, -Math.PI / 2);
      for (const f of wide ? [0.38, 0.64] : [0.5]) put("interior__display_table", W * f, zi * 0.52, 0);
      if (wide) put("interior__clothes_rack", W * 0.5, zi * 0.28, 0);
      put("interior__mannequin", pil + 0.12, zi * 0.88, 0.3);
      put("interior__mannequin", W - pil - 0.18, zi * 0.9, -0.3);
      if (wide) put("interior__mannequin", W * 0.5, zi * 0.86, 0);
      put("interior__counter", W * 0.7, zi * 0.12, 0);
      put("interior__plant", pil * 0.5 + 0.1, zi * 0.1, 0);
      if (wide) put("interior__plant", W - pil * 0.5 - 0.1, zi * 0.92, 0);
    } else if (theme && quality !== "low") {
      // fill the shop like the reference: two rows of category props (4-6), plus generic fillers
      const pool = [...theme.props, "plant", "wallShelf", "displayTable", "plant"];
      const cols = Math.max(2, Math.min(3, Math.floor((W - 2 * pil) / 0.26)));
      const rows = quality === "high" ? 2 : 1;
      let k = 0;
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
          const x = pil + ((W - 2 * pil) * (c + 0.5)) / cols + (r ? 0.05 : 0);
          const z = zF * (r ? 0.42 : 0.72);
          addProp(p, pool[k % pool.length], x, 0.014, z, 0, primary, accent);
          k++;
        }
    }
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
    const b = kit.signs.badge(premium ? "PREMIUM SPOT AVAILABLE" : "AVAILABLE", premium ? GOLD : "#3a4049", premium ? "#10151D" : "#cfd5db");
    const bw = Math.min(premium ? 0.5 : 0.3, sw);
    const bh = bw * (48 / 256);
    sign.push(face(W / 2 - bw / 2, Hg + (Ht - Hg - bh) / 2, W / 2 + bw / 2, Hg + (Ht - Hg + bh) / 2, zS, b()));
    if (premium) {
      const ge = emitOf(GOLD, KIND.led, 0.8);
      p.box(W / 2 - bw / 2 - 0.012, Hg + (Ht - Hg - bh) / 2 - 0.012, zF + 0.004, W / 2 + bw / 2 + 0.012, Hg + (Ht - Hg - bh) / 2 - 0.004, zS + 0.002, GOLD, METAL, ge);
      p.box(W / 2 - bw / 2 - 0.012, Hg + (Ht - Hg + bh) / 2 + 0.004, zF + 0.004, W / 2 + bw / 2 + 0.012, Hg + (Ht - Hg + bh) / 2 + 0.012, zS + 0.002, GOLD, METAL, ge);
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
  if (kitFrame.children.length) {
    local.add(kitFrame);
    kitFrame.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = quality !== "low";
        m.userData.slug = room?.slug ?? null;
        meshes.push(m);
      }
    });
  }
  const growMesh = grow.empty ? null : add(grow.build(), kit.city, "growth", local);
  add(merged(art), kit.art, "interior", root, false);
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

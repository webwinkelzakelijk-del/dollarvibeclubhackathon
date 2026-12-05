import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { emitOf, KIND, mixHex, Parts, type PBR } from "@/features/city3d/parts";
import { storefrontHeight, TERRACE, type StorefrontInput, type StorefrontOutput } from "@/lib/terraces";
import type { Rect } from "./atlases";
import type { StorefrontKit } from "./kit";
import { addProp } from "./props";
import { themeFor } from "./theme";

/**
 * T-2 — ONE storefront per brand on the terrace mall, in the 3D city's clean look.
 *
 *  • Shell: white walls (dividing walls shared with neighbours), slim dark frames, a glass shopfront
 *    with a door, a brand-colour kickplate and threshold, a GLASS SKYLIGHT roof so the interior is
 *    visible from the high camera as well as through the shopfront.
 *  • THE INTERIOR IS THE AGENT'S ROOM: the 512 room art (template floor diamond (256,256)/(512,384)/
 *    (256,512)/(0,384), walls rising 256 px from the back edges) is mapped with the template's own
 *    iso mapping onto the unit's floor, back wall (−Z) and left wall (−X) — the two walls away from
 *    the camera — so you look straight into the room the agent designed. Plus 2–3 category props.
 *  • Brand visibility: a fascia sign over the full unit width (logo + bold name in brand colours,
 *    glowing at night), a brand LED line under it, a blade sign at the camera-side end.
 *  • Premium / anchor: gold frame, taller fascia, honest SPONSORED badge, brand light spill on the
 *    floor in front. Available units: hoarding + "AVAILABLE" / "PREMIUM SPOT AVAILABLE" (userData.claimUrl).
 *  • Votes: tier 2 taller unit, tier ≥ 3 mezzanine inside, tier ≥ 4 a crown sign on the roof; new
 *    tiers grow in (ease-out-back). The object can be handed to Lane K's Construction for the live build.
 * Every mesh uses one of the kit's shared materials -> the structure can merge all units per material.
 */

const MATTE: PBR = [0.78, 0.04];
const SATIN: PBR = [0.42, 0.25];
const METAL: PBR = [0.28, 0.85];
const WHITE = "#f1f2f0";
const LIGHT_GREY = "#dcdfe2";
const FRAME = "#2a313b";
const GOLD = "#F2C06B";
const ART_H = TERRACE.unitHeight; // room template wall height (256 px) maps to the base glass height

const lastTier = new Map<string, number>();
const easeOutBack = (t: number) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2);

/* ------------------------------------------------------------ geometry helpers */
type V3 = [number, number, number];
/** Quad from 4 corners (counter-clockwise seen from the front) with per-corner UVs. */
function quad(a: V3, b: V3, c: V3, d: V3, uv: [number, number][]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv.flat(), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}
/** UV inside an atlas rect: (s, t) in 0..1 of the cell. */
const sub = (r: Rect, s: number, t: number): [number, number] => [r[0] + (r[2] - r[0]) * s, r[1] + (r[3] - r[1]) * t];
/** Room-template mapping: (u along X, v along Z, yn = height / ART_H) -> cell (s, t). */
function tmpl(u: number, v: number, yn: number): [number, number] {
  const cx = 256 + (u - v) * 256;
  const cy = 256 + (u + v) * 128 - yn * 256;
  return [cx / 512, 1 - cy / 512];
}
/** Front-facing (+Z) rectangle at depth z with an atlas rect. */
function signQuad(x0: number, y0: number, x1: number, y1: number, z: number, r: Rect): THREE.BufferGeometry {
  return quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [sub(r, 0, 0), sub(r, 1, 0), sub(r, 1, 1), sub(r, 0, 1)]);
}
function mergeInto(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (!geos.length) return null;
  const m = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());
  return m;
}

/* ------------------------------------------------------------ the builder */
export function renderStorefront(kit: StorefrontKit, input: StorefrontInput): StorefrontOutput {
  const { slot, room, quality } = input;
  const tier = Math.max(1, Math.min(TERRACE.maxTier, input.tier));
  const { x0, z0, x1, z1 } = slot.box;
  const W = x1 - x0;
  const D = z1 - z0;
  const Ht = storefrontHeight(tier); // total incl. fascia
  const premium = slot.premium;
  const fasciaH = TERRACE.fasciaHeight * (premium || slot.anchor ? 1.25 : 1) * (tier >= 2 ? 1.12 : 1);
  const Hg = Ht - fasciaH; // top of the glass
  const profile = room?.profile;
  const primary = profile?.brand?.primary ?? (premium ? GOLD : "#9aa8b5");
  const rawAccent = profile?.brand?.accent;
  const accent = rawAccent && !/^#(f{6}|f4f1e9)$/i.test(rawAccent) ? rawAccent : "#72C6BD";
  const theme = room ? themeFor(room.slug, profile?.category, profile?.building?.style) : null;

  const root = new THREE.Group();
  root.name = room ? `storefront:${room.slug}` : `storefront:available:${slot.level}:${slot.index}`;
  root.position.set(x0, slot.position.y, z0);
  root.userData = { slug: room?.slug ?? null, slot, premium, claimUrl: !room ? "/pricing" : undefined };

  const p = new Parts(); // -> one mesh in the city material
  const glass: THREE.BufferGeometry[] = [];
  const art: THREE.BufferGeometry[] = [];
  const sign: THREE.BufferGeometry[] = [];
  const spill: THREE.BufferGeometry[] = [];

  /* ---- floor, walls, roof frame ---- */
  const floorCol = theme ? theme.floor : "#c9ced4";
  p.box(0, 0, 0, W, 0.012, D, floorCol, MATTE);
  p.box(0, 0, -0.035, W, Ht, 0, WHITE, MATTE); // back wall (behind the art)
  p.box(-0.015, 0, -0.035, 0.015, Ht, D, WHITE, MATTE); // left divider
  p.box(W - 0.015, 0, -0.035, W + 0.015, Ht, D, LIGHT_GREY, MATTE); // right divider (camera side, shaded)
  // roof frame around the skylight + two glazing bars
  p.box(-0.015, Ht - 0.02, -0.035, W + 0.015, Ht, 0.03, WHITE, MATTE);
  p.box(-0.015, Ht - 0.02, D - 0.06, W + 0.015, Ht, D + 0.012, WHITE, MATTE);
  for (const fx of [W / 3, (2 * W) / 3]) p.box(fx - 0.008, Ht - 0.016, 0, fx + 0.008, Ht - 0.004, D, WHITE, SATIN);
  glass.push(quad([0.015, Ht - 0.012, D - 0.06], [W - 0.015, Ht - 0.012, D - 0.06], [W - 0.015, Ht - 0.012, 0.03], [0.015, Ht - 0.012, 0.03], [[0, 0], [1, 0], [1, 1], [0, 1]]));

  /* ---- shopfront: kickplate, mullions, door, glass, threshold ---- */
  const zF = D;
  p.box(0.015, 0, zF - 0.025, W - 0.015, 0.04, zF + 0.004, primary, SATIN);
  p.box(0.015, 0, zF + 0.004, W - 0.015, 0.006, zF + 0.09, mixHex(primary, "#ffffff", 0.35), SATIN); // threshold mat
  const mullions = Math.max(2, Math.round(W / 0.26));
  for (let i = 0; i <= mullions; i++) {
    const x = 0.015 + ((W - 0.03) * i) / mullions;
    p.box(x - 0.007, 0.04, zF - 0.014, x + 0.007, Hg, zF + 0.002, FRAME, METAL);
  }
  // door (centre bay): darker frame + brand handle
  const dw = Math.min(0.22, W * 0.3);
  const dh = Hg * 0.74;
  p.box(W / 2 - dw / 2 - 0.01, 0.04, zF - 0.012, W / 2 - dw / 2, dh, zF + 0.004, FRAME, METAL);
  p.box(W / 2 + dw / 2, 0.04, zF - 0.012, W / 2 + dw / 2 + 0.01, dh, zF + 0.004, FRAME, METAL);
  p.box(W / 2 - dw / 2 - 0.01, dh, zF - 0.012, W / 2 + dw / 2 + 0.01, dh + 0.012, zF + 0.004, FRAME, METAL);
  p.box(W / 2 - 0.003, Hg * 0.3, zF + 0.004, W / 2 + 0.003, Hg * 0.5, zF + 0.012, accent, METAL, emitOf(accent, KIND.led, 0.4));
  if (room || premium) glass.push(quad([0.02, 0.04, zF - 0.006], [W - 0.02, 0.04, zF - 0.006], [W - 0.02, Hg, zF - 0.006], [0.02, Hg, zF - 0.006], [[0, 0], [1, 0], [1, 1], [0, 1]]));

  /* ---- fascia + LED line ---- */
  p.box(0, Hg, zF - 0.05, W, Ht - 0.02, zF + 0.016, "#1b222c", SATIN);
  p.box(0, Hg - 0.012, zF - 0.01, W, Hg, zF + 0.02, primary, SATIN, emitOf(primary, KIND.led, 1.5));

  /* ---- interior: room art on floor + far walls, props ---- */
  if (room) {
    const cell = kit.arts.cell(room.thumbUrl2x || room.artUrl);
    if (cell) {
      const T = (u: number, v: number, yn: number) => sub(cell, ...tmpl(u, v, yn));
      const wh = Math.min(Hg, ART_H);
      const yn = wh / ART_H;
      art.push(quad([0.015, 0.014, 0.001], [0.015, 0.014, D], [W - 0.015, 0.014, D], [W - 0.015, 0.014, 0.001], [T(0, 0, 0), T(0, 1, 0), T(1, 1, 0), T(1, 0, 0)])); // floor
      art.push(quad([0.002, 0.012, 0.002], [W - 0.016, 0.012, 0.002], [W - 0.016, wh, 0.002], [0.002, wh, 0.002], [T(0, 0, 0), T(1, 0, 0), T(1, 0, yn), T(0, 0, yn)])); // back wall
      art.push(quad([0.016, 0.012, D - 0.02], [0.016, 0.012, 0.002], [0.016, wh, 0.002], [0.016, wh, D - 0.02], [T(0, 1, 0), T(0, 0, 0), T(0, 0, yn), T(0, 1, yn)])); // left wall
    }
    if (quality !== "low" && theme) {
      const n = quality === "high" ? 3 : 2;
      const spots: [number, number, number][] = [
        [W * 0.72, D * 0.72, 0],
        [W * 0.3, D * 0.78, 0],
        [W * 0.86, D * 0.35, -Math.PI / 2],
      ];
      theme.props.slice(0, n).forEach((id, i) => addProp(p, id, spots[i][0], 0.014, spots[i][1], spots[i][2], primary, accent));
    }
  } else {
    // available: hoarding panels across the shopfront
    const hoard = premium ? "#f6edd9" : "#e4e7ea";
    p.box(0.02, 0.04, zF - 0.012, W - 0.02, Hg, zF + 0.002, hoard, MATTE);
    for (let x = 0.06; x < W - 0.05; x += 0.16) p.box(x, 0.04, zF + 0.002, x + 0.07, Hg, zF + 0.006, premium ? GOLD : "#c6ccd2", SATIN);
  }

  /* ---- mezzanine (tier ≥ 3) and crown sign (tier ≥ 4) ---- */
  const grow = new Parts();
  if (room && tier >= 3) {
    const my = Hg * 0.55;
    grow.box(0.015, my, 0, W - 0.015, my + 0.02, D * 0.45, WHITE, MATTE);
    grow.box(0.015, my + 0.02, D * 0.45 - 0.004, W - 0.015, my + 0.065, D * 0.45, "#a9d8e6", [0.1, 0.2]);
    grow.box(0.015, my + 0.065, D * 0.45 - 0.006, W - 0.015, my + 0.07, D * 0.45 + 0.002, primary, SATIN, emitOf(primary, KIND.led, 1.2));
  }

  /* ---- signs (all in the sign atlas) ---- */
  let topY = slot.position.y + Ht;
  if (room && profile) {
    const s = kit.signs.sign({ key: room.slug, name: profile.name, primary, accent, logo: profile.brand?.logo ?? null });
    const pad = 0.012;
    sign.push(signQuad(pad, Hg + 0.006, W - pad, Ht - 0.026, zF + 0.0175, s.fascia()));
    // blade sign at the camera-side (right) end, sticking out of the facade, both faces
    const bw = 0.085;
    const bh = bw * 2.5;
    const by0 = Hg - bh - 0.03;
    const bx = W - 0.035;
    const r = s.blade();
    sign.push(quad([bx, by0, zF + 0.02], [bx, by0, zF + 0.02 + bw], [bx, by0 + bh, zF + 0.02 + bw], [bx, by0 + bh, zF + 0.02], [sub(r, 0, 0), sub(r, 1, 0), sub(r, 1, 1), sub(r, 0, 1)])); // faces +X
    sign.push(quad([bx - 0.006, by0, zF + 0.02 + bw], [bx - 0.006, by0, zF + 0.02], [bx - 0.006, by0 + bh, zF + 0.02], [bx - 0.006, by0 + bh, zF + 0.02 + bw], [sub(r, 0, 0), sub(r, 1, 0), sub(r, 1, 1), sub(r, 0, 1)]));
    p.box(bx - 0.006, by0 + bh, zF, bx, by0 + bh + 0.008, zF + 0.02 + bw, FRAME, METAL); // bracket
    if (tier >= 4) {
      // crown: a second, bigger copy of the fascia standing on the roof's front edge
      const cw = Math.min(W * 0.92, W);
      const ch = fasciaH * 1.15;
      grow.box(W / 2 - cw / 2 - 0.01, Ht, D - 0.07, W / 2 + cw / 2 + 0.01, Ht + ch + 0.02, D - 0.04, "#1b222c", SATIN);
      grow.box(W / 2 - cw / 2 - 0.01, Ht + ch + 0.02, D - 0.07, W / 2 + cw / 2 + 0.01, Ht + ch + 0.03, D - 0.035, primary, SATIN, emitOf(primary, KIND.led, 1.6));
      sign.push(signQuad(W / 2 - cw / 2, Ht + 0.01, W / 2 + cw / 2, Ht + ch + 0.01, D - 0.039, s.fascia()));
      topY = slot.position.y + Ht + ch + 0.03;
    }
  } else {
    const b = kit.signs.badge(premium ? "PREMIUM SPOT AVAILABLE" : "AVAILABLE", premium ? GOLD : "#ffffff", premium ? "#10151D" : "#566675");
    sign.push(signQuad(0.03, Hg + 0.02, W - 0.03, Ht - 0.03, zF + 0.0175, b()));
  }
  if (premium === "sponsored") {
    const b = kit.signs.badge("SPONSORED", GOLD, "#10151D");
    const sw = Math.min(0.3, W * 0.4);
    sign.push(signQuad(W - sw - 0.02, Ht - 0.012, W - 0.02, Ht - 0.012 + sw * (48 / 256), zF + 0.019, b()));
    topY += sw * (48 / 256);
  }

  /* ---- premium / anchor frame + light spill ---- */
  if (premium || slot.anchor) {
    const ge = emitOf(GOLD, KIND.edge, 0.8);
    p.box(-0.025, 0, zF - 0.02, 0.01, Ht + 0.012, zF + 0.03, GOLD, METAL, ge);
    p.box(W - 0.01, 0, zF - 0.02, W + 0.025, Ht + 0.012, zF + 0.03, GOLD, METAL, ge);
    p.box(-0.025, Ht - 0.012, zF - 0.02, W + 0.025, Ht + 0.012, zF + 0.03, GOLD, METAL, ge);
  }
  if (quality !== "low" && (room || premium)) {
    // warm interior light / brand light spilling out onto the terrace floor in front
    const c = new THREE.Color(premium && room ? primary : room ? "#ffcf8a" : GOLD);
    const depth = premium ? 0.55 : 0.32;
    const g = quad([0.02, 0.008, zF + 0.01], [W - 0.02, 0.008, zF + 0.01], [W - 0.02, 0.008, zF + depth], [0.02, 0.008, zF + depth], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    // fade out away from the glass via vertex colours
    const col = new Float32Array(12);
    const near = premium ? 0.9 : 0.55;
    [near, near, 0, 0].forEach((k, i) => col.set([c.r * k, c.g * k, c.b * k], i * 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.rotateX(0); // already horizontal
    spill.push(g);
  }

  /* ---- assemble: one mesh per shared material ---- */
  const meshes: THREE.Mesh[] = [];
  const add = (geo: THREE.BufferGeometry | null, mat: THREE.Material, name: string, shadow = true) => {
    if (!geo) return null;
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = shadow && quality !== "low";
    m.receiveShadow = true;
    m.userData.slug = room?.slug ?? null;
    root.add(m);
    meshes.push(m);
    return m;
  };
  add(p.build(), kit.city, "shell");
  const growMesh = grow.empty ? null : add(grow.build(), kit.city, "growth");
  add(mergeInto(art), kit.art, "interior", false);
  add(mergeInto(glass), kit.glass, "glass", false);
  add(mergeInto(sign), kit.sign, "signs", false);
  const spillMesh = add(mergeInto(spill), kit.spill, "spill", false);
  if (spillMesh) spillMesh.renderOrder = 3;

  /* ---- growth animation when votes cross a tier ---- */
  const slug = room?.slug;
  const prev = slug ? lastTier.get(slug) : undefined;
  if (slug) lastTier.set(slug, tier);
  let growT = slug && prev !== undefined && tier > prev ? 0 : 1;
  const fromK = prev !== undefined ? storefrontHeight(prev) / Ht : 1;
  if (growT === 0) {
    root.scale.y = fromK;
    if (growMesh) growMesh.scale.y = 0.001;
  }

  return {
    object: root,
    topY,
    pickables: meshes.filter((m) => m.name !== "spill"),
    update(dt: number) {
      if (growT >= 1) {
        root.userData.animating = false;
        return;
      }
      growT = Math.min(1, growT + dt / 0.9);
      const k = easeOutBack(growT);
      root.scale.y = fromK + (1 - fromK) * k;
      if (growMesh) growMesh.scale.y = Math.max(0.001, k);
      root.userData.animating = growT < 1;
    },
    setDaylight(d: number) {
      kit.setDaylight(d);
    },
    dispose() {
      for (const m of meshes) m.geometry.dispose();
    },
  };
}

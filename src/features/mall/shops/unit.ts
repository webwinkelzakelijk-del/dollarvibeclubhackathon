import type * as THREE_NS from "three";
import { MALL, MALL_PITCH_DEG, unitFootprint, unitHeight, type UnitInput, type UnitKit, type UnitOutput } from "@/lib/mall";
import { buildProp, type PropCtx } from "./props";
import { themeFor } from "./theme";
import { bladeTexture, fasciaTexture, hoardingTexture, PAL, pixelLogo, roomArtTexture, screenPixelTexture, shade, signTexture, tagTexture } from "./textures";

/**
 * MALL-2 — one cutaway shop unit per room.
 *
 * THE ROOM ART IS THE INTERIOR: the agent's 512 room (template: floor diamond (256,256)/(512,384)/
 * (256,512)/(0,384), walls rising 256 px from the floor's back edges) is texture-mapped onto the
 * unit's 3D floor and its two FAR walls (−X and −Z, away from the camera) with the template's own
 * iso mapping, so from the mall camera you look straight into the agent's room. The camera-side
 * walls and the ceiling are cut away (only a low cut edge remains).
 *
 * Brand visibility: a camera-facing pixel sign board (logo + name in VT5x7, 1 texel ≈ 1 low-res px
 * at zoom 1 on a 1440 px viewport), a lit brand edge, a fascia on the shop front, a blade sign at
 * the walkway corner, tag boards (ON AIR, FOCUS 25:00…) and in-store screens from profile.space.
 * Growth: tier 2 = mezzanine above the room, tier 3 = double-height sign with marquee lights,
 * tier ≥ 4 = an extra storey. New tiers grow in with an ease-out-back animation.
 * Construction: triggerConstruction(slug) plays hoarding -> scaffold -> unit assembles bottom-up
 * -> sign lights up, then calls the onMovedIn listeners ("New neighbor moved in", MALL-3).
 */

/** World units per sign texel on a camera-facing board (= MALL-1's TEXEL.x: 1 texel ≈ 1 art pixel at default zoom). */
export const SIGN_TEXEL = 0.0105;
/** MALL-2 material names -> MALL-1 MallKit palette names (same UnitKit contract). */
const MAT_ALIAS: Record<string, string> = { slab: "slate", trim: "offwhite", light: "lamp", screen: "tealGlow" };
const PITCH = (MALL_PITCH_DEG * Math.PI) / 180;
const ART_H = MALL.unitHeight; // the room template's wall height maps to the base unit height

/* ------------------------------- module state ------------------------------- */
const lastTier = new Map<string, number>();
const pendingBuild = new Set<string>();
const movedIn = new Set<(slug: string) => void>();

/** Play the construction sequence for a slug (call on `room.placed`); the unit picks it up on its next render/update. */
export function triggerConstruction(slug: string) {
  pendingBuild.add(slug);
}
/** Listen for "a new neighbour moved in" (fires when a construction sequence finishes). */
export function onMovedIn(cb: (slug: string) => void): () => void {
  movedIn.add(cb);
  return () => movedIn.delete(cb);
}

const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/* --------------------------------- builder --------------------------------- */

export function renderUnit(kit: UnitKit, input: UnitInput): UnitOutput {
  const THREE = kit.THREE;
  const { slot, room, quality, daylight } = input;
  const tier = Math.max(1, Math.min(MALL.maxTier, input.tier));
  const fp = unitFootprint(slot).box;
  const W = fp.x1 - fp.x0;
  const D = fp.z1 - fp.z0;
  const h = unitHeight(tier);
  const y0 = slot.position.y;
  const night = 1 - daylight;

  // premium / anchor flags (MALL-1 adds them to MallSlot; read defensively until then)
  const premium = (((slot as { premium?: string | null }).premium ?? null) || null) as "sponsored" | "prime" | null;
  const root = new THREE.Group();
  root.name = room ? `unit:${room.slug}` : `unit:available:${slot.cell.join(",")}`;
  root.position.set(fp.x0, y0, fp.z0);
  root.userData.slug = room?.slug ?? null;
  root.userData.slot = slot;

  const owned: { dispose(): void }[] = [];
  const geo = <T extends THREE_NS.BufferGeometry>(g: T) => (owned.push(g), g);
  const own = <T extends THREE_NS.Material>(m: T) => (owned.push(m), m);
  const mat = (name: string) => kit.material(MAT_ALIAS[name] ?? name) as THREE_NS.Material;
  const brandMat = (hex: string, emissive = false) => kit.brandMaterial(hex, { emissive }) as THREE_NS.Material;
  const mesh = (g: THREE_NS.BufferGeometry, m: THREE_NS.Material, parent: THREE_NS.Object3D = root) => {
    const o = new THREE.Mesh(g, m);
    o.castShadow = quality !== "low";
    o.receiveShadow = true;
    parent.add(o);
    return o;
  };
  const boxAt = (x0: number, y0b: number, z0: number, x1: number, y1: number, z1: number, m: THREE_NS.Material, parent: THREE_NS.Object3D = root) => {
    const o = mesh(geo(new THREE.BoxGeometry(Math.max(1e-3, x1 - x0), Math.max(1e-3, y1 - y0b), Math.max(1e-3, z1 - z0))), m, parent);
    o.position.set((x0 + x1) / 2, (y0b + y1) / 2, (z0 + z1) / 2);
    return o;
  };

  const profile = room?.profile;
  const primary = profile?.brand?.primary ?? PAL.sign;
  const rawAccent = profile?.brand?.accent;
  const accent = rawAccent && !/^#(f{6}|f4f1e9)$/i.test(rawAccent) ? rawAccent : PAL.screen;
  const theme = room ? themeFor(room.slug, profile?.category, profile?.building?.style) : null;

  // parts that grow in on tier change / assemble during construction
  const body = new THREE.Group(); // floor, walls, art
  const growth = new THREE.Group(); // mezzanine / storey
  const signGroup = new THREE.Group(); // hero sign + blade + fascia
  root.add(body, growth, signGroup);

  /* ---------------- floor slab + art floor ---------------- */
  boxAt(-0.01, -MALL.slab, -0.01, W + 0.01, 0, D + 0.01, mat("slab"), body);
  // brand accent edge on the slab (walkway side reads in brand colour)
  boxAt(-0.012, -0.012, D - 0.006, W + 0.012, 0.002, D + 0.012, brandMat(accent), body);
  boxAt(W - 0.006, -0.012, -0.012, W + 0.012, 0.002, D + 0.012, brandMat(accent), body);

  const artMat = own(new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(0.92 + 0.08 * daylight), transparent: true, alphaTest: 0.5, side: THREE.FrontSide }));
  const floorTint = theme ? shade(theme.floor, -0.1) : PAL.shadow;
  const floorBase = mesh(geo(new THREE.PlaneGeometry(W, D)), brandMat(floorTint), body);
  floorBase.rotation.x = -Math.PI / 2;
  floorBase.position.set(W / 2, 0.001, D / 2);

  // template mapping: (u along X, v along Z, y up) -> canvas px -> UV
  const uvOf = (u: number, v: number, yn: number) => {
    const cx = 256 + (u - v) * 256;
    const cy = 256 + (u + v) * 128 - yn * 256;
    return [cx / 512, 1 - cy / 512];
  };
  const quad = (p: [number, number, number][], uv: number[][], m: THREE_NS.Material) => {
    const g = geo(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.Float32BufferAttribute(p.flat(), 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv.flat(), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.computeVertexNormals();
    return mesh(g, m, body);
  };
  const wallTop = Math.min(h, ART_H);
  if (room) {
    // floor (y = 0.002): corners back(0,0) right(W,0) front(W,D) left(0,D)
    quad(
      [
        [0, 0.002, 0],
        [0, 0.002, D],
        [W, 0.002, D],
        [W, 0.002, 0],
      ],
      [uvOf(0, 0, 0), uvOf(0, 1, 0), uvOf(1, 1, 0), uvOf(1, 0, 0)],
      artMat,
    );
    // far-left wall: plane x = 0 (normal +X), v along Z
    quad(
      [
        [0.001, 0, 0],
        [0.001, wallTop, 0],
        [0.001, wallTop, D],
        [0.001, 0, D],
      ],
      [uvOf(0, 0, 0), uvOf(0, 0, wallTop / ART_H), uvOf(0, 1, wallTop / ART_H), uvOf(0, 1, 0)],
      artMat,
    );
    // far-right wall: plane z = 0 (normal +Z), u along X
    quad(
      [
        [0, 0, 0.001],
        [W, 0, 0.001],
        [W, wallTop, 0.001],
        [0, wallTop, 0.001],
      ],
      [uvOf(0, 0, 0), uvOf(1, 0, 0), uvOf(1, 0, wallTop / ART_H), uvOf(0, 0, wallTop / ART_H)],
      artMat,
    );
    void roomArtTexture(room.thumbUrl2x || room.artUrl).then((t) => {
      if (!t || disposed) return;
      artMat.map = t;
      artMat.needsUpdate = true;
      invalidate();
    });
  }
  // wall shells behind the art (thickness + top cap) and the wall above the art when the unit is taller
  const wallMat = theme ? brandMat(theme.wall) : mat("wall");
  boxAt(-0.03, 0, -0.03, 0, h, D, wallMat, body);
  boxAt(-0.03, 0, -0.03, W, h, 0, wallMat, body);
  boxAt(-0.034, h, -0.034, 0.004, h + 0.012, D, mat("trim"), body);
  boxAt(-0.034, h, -0.034, W, h + 0.012, 0.004, mat("trim"), body);
  // cutaway stubs on the camera-side edges (low wall, light cut line on top)
  boxAt(W - 0.02, 0, 0, W, 0.05, D, mat("slab"), body);
  boxAt(0, 0, D - 0.02, W, 0.05, D, mat("slab"), body);
  boxAt(W - 0.022, 0.05, 0, W + 0.002, 0.056, D, mat("trim"), body);
  boxAt(0, 0.05, D - 0.022, W, 0.056, D + 0.002, mat("trim"), body);
  // corner pillars
  for (const [px, pz] of [
    [W, D],
    [W, 0],
    [0, D],
  ] as [number, number][])
    boxAt(px - 0.018, 0, pz - 0.018, px + 0.004, h, pz + 0.004, mat("steel"), body);

  /* ---------------- props (front zone, camera side) ---------------- */
  if (theme && quality !== "low") {
    const pc: PropCtx = { THREE, mat, brand: brandMat, primary, accent };
    const spots: [number, number, number][] = [
      [W * 0.72, D * 0.8, 0],
      [W * 0.42, D * 0.84, 0],
      [W * 0.86, D * 0.46, -Math.PI / 2],
    ];
    theme.props.slice(0, quality === "high" ? 3 : 2).forEach((id, i) => {
      const p = buildProp(id, pc);
      if (!p) return;
      const [x, z, r] = spots[i];
      p.position.set(x, 0.002, z);
      p.rotation.y = r;
      p.traverse((o) => (o as THREE_NS.Mesh).isMesh && owned.push((o as THREE_NS.Mesh).geometry));
      body.add(p);
    });
  }

  /* ---------------- growth: mezzanine (t2) and storeys (t>=4) ---------------- */
  if (tier >= 2) {
    // mezzanine slab above the room, over the back half, with a glass railing + brand glow
    const my = ART_H + 0.01;
    const md = D * 0.5;
    boxAt(0, my, 0, W, my + 0.03, md, mat("slab"), growth);
    boxAt(0, my + 0.03, md - 0.006, W, my + 0.075, md, mat("glass"), growth);
    boxAt(0, my + 0.075, md - 0.008, W, my + 0.082, md + 0.002, brandMat(primary, true), growth);
    if (theme && quality !== "low") {
      const pc: PropCtx = { THREE, mat, brand: brandMat, primary, accent };
      const pr = buildProp(theme.props[theme.props.length - 1], pc);
      if (pr) {
        pr.position.set(W * 0.3, my + 0.03, md * 0.5);
        pr.traverse((o) => (o as THREE_NS.Mesh).isMesh && owned.push((o as THREE_NS.Mesh).geometry));
        growth.add(pr);
      }
    }
  }
  if (tier >= 4) {
    // extra storey: window bands on the far walls above the mezzanine, lit warm at night
    const sy = ART_H + 0.1;
    const top = h - 0.01;
    const win = brandMat(night > 0.5 ? "#F2C06B" : "#9DB4C8", night > 0.5);
    for (let x = 0.06; x < W - 0.05; x += 0.12) boxAt(x, sy + 0.02, 0.002, x + 0.07, top - 0.03, 0.008, win, growth);
    for (let z = 0.06; z < D - 0.05; z += 0.12) boxAt(0.002, sy + 0.02, z, 0.008, top - 0.03, z + 0.07, win, growth);
    boxAt(0, top, 0, W, top + 0.02, D * 0.5, mat("slab"), growth);
  }

  /* ---------------- shop front: fascia on the facing edge ---------------- */
  let topY = y0 + h + 0.012;
  if (room && profile) {
    const spec = { name: profile.name, brand: primary, accent, tag: theme?.tag };
    const fasciaH = 0.05;
    const fy = Math.min(h, ART_H) - fasciaH;
    const fTex = fasciaTexture(spec, 48);
    owned.push(fTex);
    const fMat = own(new THREE.MeshBasicMaterial({ map: fTex }));
    const along = slot.facing === "+x" || slot.facing === "-x" ? D : W;
    const fascia = mesh(geo(new THREE.BoxGeometry(along, fasciaH, 0.012)), fMat, signGroup);
    switch (slot.facing) {
      case "+x":
        fascia.position.set(W - 0.006, fy + fasciaH / 2, D / 2);
        fascia.rotation.y = Math.PI / 2;
        break;
      case "-x":
        fascia.position.set(0.012, fy + fasciaH / 2, D / 2);
        fascia.rotation.y = Math.PI / 2;
        break;
      case "+z":
        fascia.position.set(W / 2, fy + fasciaH / 2, D - 0.006);
        break;
      default:
        fascia.position.set(W / 2, fy + fasciaH / 2, 0.012);
    }

    /* ---------------- hero sign board (camera-facing) ---------------- */
    const s = signTexture(spec, 84);
    owned.push(s.tex);
    void pixelLogo(profile.brand?.logo, 12).then((logo) => {
      if (logo && !disposed) {
        s.draw(logo);
        invalidate();
      }
    });
    const big = Math.min(1.9, (tier >= 3 ? 1.45 : 1) * (premium ? 1.5 : 1));
    const bw = s.w * SIGN_TEXEL * big;
    const bh = s.h * SIGN_TEXEL * big;
    const board = new THREE.Group();
    const lift = 0.05;
    // over the back corner, centred on the unit on screen (x - z = W/2 - D/2): the room stays visible
    const bz = 0.1;
    const bx = W / 2 - D / 2 + bz;
    board.position.set(bx, h + lift + bh / 2, bz);
    board.rotation.order = "YXZ";
    board.rotation.y = Math.PI / 4; // face the camera (+X+Z)
    board.rotation.x = -PITCH * 0.85; // lean back toward the camera for crisp pixel text
    signGroup.add(board);
    const face = mesh(geo(new THREE.PlaneGeometry(bw, bh)), own(new THREE.MeshBasicMaterial({ map: s.tex, toneMapped: false })), board);
    face.position.z = 0.006;
    face.castShadow = false;
    mesh(geo(new THREE.BoxGeometry(bw + 0.02, bh + 0.02, 0.01)), mat("navy"), board);
    const edge = mesh(geo(new THREE.BoxGeometry(bw + 0.02, 0.008, 0.014)), brandMat(primary, true), board);
    edge.position.y = -bh / 2 - 0.014;
    // posts down to the unit top
    for (const sx of [-bw * 0.32, bw * 0.32]) {
      const post = mesh(geo(new THREE.BoxGeometry(0.012, lift + 0.01, 0.012)), mat("steel"), signGroup);
      post.position.set(bx + sx * Math.SQRT1_2, h + (lift + 0.01) / 2, bz - sx * Math.SQRT1_2);
    }
    if (tier >= 3) {
      // marquee bulbs around the double-height sign
      const bulbs = new THREE.Group();
      board.add(bulbs);
      const bm = brandMat(PAL.sign, true);
      const n = Math.max(6, Math.round(bw / 0.05));
      const bg = geo(new THREE.BoxGeometry(0.014, 0.014, 0.014));
      for (let i = 0; i <= n; i++) {
        const x = -bw / 2 - 0.012 + ((bw + 0.024) * i) / n;
        for (const y of [bh / 2 + 0.016, -bh / 2 - 0.03]) {
          const b = mesh(bg, bm, bulbs);
          b.position.set(x, y, 0.01);
          b.castShadow = false;
        }
      }
      bulbs.userData.marquee = true;
    }
    topY = y0 + h + lift + bh + 0.012;

    /* ---------------- blade sign at the walkway corner ---------------- */
    const bt = bladeTexture(spec);
    owned.push(bt);
    const bImg = bt.image as HTMLCanvasElement;
    const bladeW = bImg.width * SIGN_TEXEL * 0.9;
    const bladeH = bImg.height * SIGN_TEXEL * 0.9;
    const bMat = own(new THREE.MeshBasicMaterial({ map: bt, toneMapped: false }));
    const blade = mesh(geo(new THREE.BoxGeometry(bladeW, bladeH, 0.012)), bMat, signGroup);
    const by = Math.min(h - 0.02, ART_H) - bladeH / 2;
    const out = 0.07;
    switch (slot.facing) {
      case "+x":
        blade.position.set(W + out, by, D - 0.01);
        break;
      case "-x":
        blade.position.set(-out, by, D - 0.01);
        break;
      case "+z":
        blade.position.set(W - 0.01, by, D + out);
        blade.rotation.y = Math.PI / 2;
        break;
      default:
        blade.position.set(W - 0.01, by, -out);
        blade.rotation.y = Math.PI / 2;
    }

    /* ---------------- tag board (ON AIR, FOCUS 25:00 …) ---------------- */
    if (theme?.tag) {
      const t = tagTexture(theme.tag.text, theme.tag.color);
      owned.push(t.tex);
      const tw = t.w * SIGN_TEXEL;
      const th = t.h * SIGN_TEXEL;
      const tag = new THREE.Group();
      tag.position.set(-bw / 2 + tw / 2, -bh / 2 - th / 2 - 0.012, 0.004);
      mesh(geo(new THREE.PlaneGeometry(tw, th)), own(new THREE.MeshBasicMaterial({ map: t.tex, toneMapped: false })), tag);
      board.add(tag);
      tag.userData.blink = theme.tag.text === "ON AIR";
    }

    /* ---------------- in-store screen from profile.space.screens ---------------- */
    const scr = profile.space?.screens?.[0];
    if (scr && quality !== "low") {
      const tex = screenPixelTexture(scr.title ?? scr.kind.toUpperCase(), scr.price ?? scr.body ?? undefined, primary);
      owned.push(tex);
      const sw = 64 * SIGN_TEXEL * 0.6;
      const sh = 36 * SIGN_TEXEL * 0.6;
      const scrG = new THREE.Group();
      scrG.position.set(0.03, Math.min(h, ART_H) + 0.02 + sh / 2, D * 0.72);
      scrG.rotation.order = "YXZ";
      scrG.rotation.y = Math.PI / 4;
      scrG.rotation.x = -PITCH * 0.6;
      mesh(geo(new THREE.PlaneGeometry(sw, sh)), own(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })), scrG);
      const fr = mesh(geo(new THREE.BoxGeometry(sw + 0.016, sh + 0.016, 0.008)), mat("navy"), scrG);
      fr.position.z = -0.006;
      signGroup.add(scrG);
      topY = Math.max(topY, y0 + Math.min(h, ART_H) + 0.03 + sh + 0.01);
    }
    if (premium === "sponsored") {
      // honest labelling: a small gold SPONSORED badge on the sign
      const sp = tagTexture("SPONSORED", PAL.sign);
      owned.push(sp.tex);
      const sw2 = sp.w * SIGN_TEXEL;
      const sh2 = sp.h * SIGN_TEXEL;
      const badge = mesh(geo(new THREE.PlaneGeometry(sw2, sh2)), own(new THREE.MeshBasicMaterial({ map: sp.tex, toneMapped: false })), board);
      badge.position.set(bw / 2 - sw2 / 2, bh / 2 + sh2 / 2 + 0.008, 0.008);
      badge.castShadow = false;
      topY += sh2 + 0.01;
    }
  } else {
    /* ---------------- available unit: low hoarding + "AVAILABLE" / "PREMIUM SPOT" board ---------------- */
    const ht = hoardingTexture(premium ? PAL.sign : PAL.shadow, premium ? "CLAIM" : "LEASE");
    owned.push(ht);
    const hm = own(new THREE.MeshBasicMaterial({ map: ht }));
    const hgt = 0.1;
    const a = mesh(geo(new THREE.BoxGeometry(W, hgt, 0.01)), hm, body);
    a.position.set(W / 2, hgt / 2, D - 0.01);
    const b = mesh(geo(new THREE.BoxGeometry(D, hgt, 0.01)), hm, body);
    b.rotation.y = Math.PI / 2;
    b.position.set(W - 0.01, hgt / 2, D / 2);
    if (premium) {
      const s2 = signTexture({ name: premium ? "PREMIUM SPOT" : "AVAILABLE", brand: premium ? PAL.sign : "#26303f", accent: PAL.screen }, 84);
      owned.push(s2.tex);
      s2.draw(null);
      const bw = s2.w * SIGN_TEXEL * (premium ? 1.3 : 0.9);
      const bh = s2.h * SIGN_TEXEL * (premium ? 1.3 : 0.9);
      const board = new THREE.Group();
      const bz = 0.1;
      const bx = W / 2 - D / 2 + bz;
      board.position.set(bx, h * 0.6 + bh / 2, bz);
      board.rotation.order = "YXZ";
      board.rotation.y = Math.PI / 4;
      board.rotation.x = -PITCH * 0.85;
      mesh(geo(new THREE.PlaneGeometry(bw, bh)), own(new THREE.MeshBasicMaterial({ map: s2.tex, toneMapped: false, transparent: !premium, opacity: premium ? 1 : 0.85 })), board);
      if (premium) {
        const t2 = tagTexture("AVAILABLE - CLAIM IT", PAL.screen);
        owned.push(t2.tex);
        const tw = t2.w * SIGN_TEXEL;
        const th = t2.h * SIGN_TEXEL;
        const tg = mesh(geo(new THREE.PlaneGeometry(tw, th)), own(new THREE.MeshBasicMaterial({ map: t2.tex, toneMapped: false })), board);
        tg.position.set(-bw / 2 + tw / 2, -bh / 2 - th / 2 - 0.01, 0.002);
        root.userData.claimUrl = "/pricing";
      }
      body.add(board);
      topY = y0 + h * 0.6 + bh + 0.04;
    }
  }

  /* ---------------- premium frame + brand light spill on the walkway ---------------- */
  if (premium) {
    const gold = mat("gold");
    boxAt(W - 0.026, 0, D - 0.026, W + 0.01, h + 0.02, D + 0.01, gold, body);
    boxAt(W - 0.026, 0, -0.01, W + 0.01, h + 0.02, 0.02, gold, body);
    boxAt(-0.01, 0, D - 0.026, 0.02, h + 0.02, D + 0.01, gold, body);
    boxAt(W - 0.02, h, -0.01, W + 0.012, h + 0.03, D + 0.012, gold, body);
    boxAt(-0.01, h, D - 0.02, W + 0.012, h + 0.03, D + 0.012, gold, body);
    if (quality !== "low") {
      const wk = unitFootprint(slot).walkway;
      const spill = mesh(
        geo(new THREE.PlaneGeometry(wk.x1 - wk.x0, wk.z1 - wk.z0)),
        own(new THREE.MeshBasicMaterial({ color: room ? primary : PAL.sign, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })),
        root,
      );
      spill.rotation.x = -Math.PI / 2;
      spill.position.set((wk.x0 + wk.x1) / 2 - fp.x0, 0.004, (wk.z0 + wk.z1) / 2 - fp.z0);
      spill.castShadow = spill.receiveShadow = false;
    }
  }
  root.userData.premium = premium;

  /* ---------------- animation state ---------------- */
  const slug = room?.slug;
  const prevTier = slug ? lastTier.get(slug) : undefined;
  if (slug) lastTier.set(slug, tier);
  let growT = slug && prevTier !== undefined && tier > prevTier ? 0 : 1;
  let buildT = slug && pendingBuild.has(slug) ? 0 : -1;
  if (slug && buildT === 0) pendingBuild.delete(slug);
  let scaffold: THREE_NS.Group | null = null;
  let hoard: THREE_NS.Group | null = null;
  let disposed = false;
  let dirty = false;
  const invalidate = () => {
    dirty = true;
    root.userData.dirty = true;
  };

  function startBuild() {
    buildT = 0;
    hoard = new THREE.Group();
    const ht = hoardingTexture(primary, "COMING SOON");
    owned.push(ht);
    const hm = own(new THREE.MeshBasicMaterial({ map: ht }));
    const hh = 0.24;
    const a = mesh(geo(new THREE.BoxGeometry(W + 0.04, hh, 0.014)), hm, hoard);
    a.position.set(W / 2, hh / 2, D + 0.03);
    const b = mesh(geo(new THREE.BoxGeometry(D + 0.04, hh, 0.014)), hm, hoard);
    b.rotation.y = Math.PI / 2;
    b.position.set(W + 0.03, hh / 2, D / 2);
    root.add(hoard);
    scaffold = new THREE.Group();
    const pole = geo(new THREE.BoxGeometry(0.008, h + 0.1, 0.008));
    const bar = geo(new THREE.BoxGeometry(W, 0.008, 0.008));
    const barZ = geo(new THREE.BoxGeometry(0.008, 0.008, D));
    const sm = mat("gold");
    for (const x of [0, W / 2, W]) {
      const p = mesh(pole, sm, scaffold);
      p.position.set(x, (h + 0.1) / 2, D + 0.05);
    }
    for (const z of [0, D / 2, D]) {
      const p = mesh(pole, sm, scaffold);
      p.position.set(W + 0.05, (h + 0.1) / 2, z);
    }
    for (let y = 0.15; y < h + 0.1; y += 0.15) {
      const bx = mesh(bar, sm, scaffold);
      bx.position.set(W / 2, y, D + 0.05);
      const bz = mesh(barZ, sm, scaffold);
      bz.position.set(W + 0.05, y, D / 2);
    }
    root.add(scaffold);
  }
  if (buildT === 0) startBuild();

  const BUILD = { hoard: 0.9, scaffold: 1.8, assemble: 3.4, strip: 4.1, light: 5.0 };
  const applyBuild = (t: number) => {
    // hoarding rises, scaffold grows, body assembles bottom-up, hoarding+scaffold leave, sign lights up
    if (hoard) hoard.scale.y = Math.max(0.001, t < BUILD.assemble ? easeOutBack(clamp01(t / BUILD.hoard)) : 1 - clamp01((t - BUILD.assemble) / (BUILD.strip - BUILD.assemble)));
    if (scaffold) {
      scaffold.scale.y = Math.max(0.001, t < BUILD.assemble ? clamp01((t - BUILD.hoard) / (BUILD.scaffold - BUILD.hoard)) : 1 - clamp01((t - BUILD.assemble) / (BUILD.strip - BUILD.assemble)));
      scaffold.visible = t > BUILD.hoard;
    }
    const k = clamp01((t - BUILD.scaffold) / (BUILD.assemble - BUILD.scaffold));
    body.scale.y = Math.max(0.001, easeOutBack(k));
    growth.scale.y = Math.max(0.001, clamp01((k - 0.6) / 0.4));
    const lit = t > BUILD.strip ? clamp01((t - BUILD.strip) / (BUILD.light - BUILD.strip)) : 0;
    signGroup.visible = t > BUILD.strip;
    signGroup.scale.setScalar(lit > 0 ? 0.6 + 0.4 * easeOutBack(lit) : 0.001);
    // flicker on
    signGroup.traverse((o) => {
      const m = (o as THREE_NS.Mesh).material as THREE_NS.MeshBasicMaterial | undefined;
      if (m && "opacity" in m && m.map) {
        m.transparent = lit < 1;
        m.opacity = lit < 1 ? (Math.sin(t * 40) > 0 ? lit : lit * 0.3) : 1;
      }
    });
  };
  if (buildT === 0) applyBuild(0);
  if (growT === 0) growth.scale.y = 0.001;

  const update = (dt: number, t: number) => {
    if (disposed) return;
    if (slug && buildT < 0 && pendingBuild.has(slug)) {
      pendingBuild.delete(slug);
      startBuild();
    }
    if (buildT >= 0) {
      buildT += dt;
      applyBuild(buildT);
      if (buildT >= BUILD.light) {
        buildT = -1;
        for (const o of [hoard, scaffold]) if (o) root.remove(o);
        hoard = scaffold = null;
        body.scale.y = growth.scale.y = 1;
        signGroup.scale.setScalar(1);
        signGroup.visible = true;
        if (slug) movedIn.forEach((cb) => cb(slug));
      }
      root.userData.animating = true;
      return;
    }
    if (growT < 1) {
      growT = Math.min(1, growT + dt / 0.9);
      growth.scale.y = Math.max(0.001, easeOutBack(growT));
      signGroup.scale.setScalar(1 + 0.12 * Math.sin(growT * Math.PI));
      root.userData.animating = growT < 1;
      return;
    }
    // ambient: ON AIR blink + marquee chase (cheap; only called while the scene animates)
    if (quality !== "low") {
      signGroup.traverse((o) => {
        if (o.userData.blink) o.visible = Math.sin(t * 3) > -0.6;
        if (o.userData.marquee) o.children.forEach((b, i) => (b.visible = (i + Math.floor(t * 6)) % 3 !== 0));
      });
    }
    root.userData.animating = false;
  };

  const pickables: THREE_NS.Object3D[] = [];
  root.traverse((o) => (o as THREE_NS.Mesh).isMesh && pickables.push(o));
  for (const o of pickables) o.userData.slug = room?.slug ?? null;

  return {
    object: root,
    topY,
    pickables,
    update,
    dispose() {
      disposed = true;
      for (const o of owned) o.dispose();
      void dirty;
    },
  };
}

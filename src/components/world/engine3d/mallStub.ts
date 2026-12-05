/**
 * STUB MALL (host integration only; MALL-1's mountMall replaces it via src/features/mall/index.ts).
 * Uses the real layout contract (src/lib/mall.ts): every slot is a box unit on its floor, with back
 * walls (cutaway), a gallery slab, a brand sign with pixel text, and "available" hoardings.
 * Implements the MallHandle contract: pick, hover, focus, levels, construct.
 */
import type * as THREE_NS from "three";
import type { LiveRoom } from "@/lib/rooms";
import { cellToSlot, floorY, MALL, MALL_LEVELS, mallSlots, tierOf, unitFootprint, unitHeight, levelY, type MallSlot } from "@/lib/mall";
import type { MallHandle, Scene3D } from "./types";
import { MALL_CAMERA } from "./mallcam";

type Unit = { slug: string | null; slot: MallSlot; group: THREE_NS.Group; body: THREE_NS.Mesh; mats: THREE_NS.MeshStandardMaterial[]; baseEmissive: number };

export function mountMall(ctx: Scene3D, initial: LiveRoom[]): MallHandle {
  const THREE = ctx.THREE;
  const root = new THREE.Group();
  root.name = "mall-stub";
  ctx.scene.add(root);

  const navy = new THREE.MeshStandardMaterial({ color: "#18202b", roughness: 0.9 });
  const slate = new THREE.MeshStandardMaterial({ color: "#566675", roughness: 0.8 });
  const wallMat = new THREE.MeshStandardMaterial({ color: "#d8dcdc", roughness: 0.85 });
  const hoardMat = new THREE.MeshStandardMaterial({ color: "#3f4c5e", roughness: 0.9 });
  const courtMat = new THREE.MeshStandardMaterial({ color: "#3a7fe0", roughness: 0.6 });
  const goldMat = new THREE.MeshStandardMaterial({ color: "#f2c06b", emissive: "#f2c06b", emissiveIntensity: 0.5, roughness: 0.4 });
  const box = new THREE.BoxGeometry(1, 1, 1);

  // atrium floor + a court + the Tribe Center arch
  const atrium = new THREE.Mesh(new THREE.BoxGeometry(2, 0.05, 2), navy);
  atrium.position.set(1, -0.025, 1);
  const court = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.01, 0.8), courtMat);
  court.position.set(1, 0.006, 1);
  const arch = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.035, 8, 24, Math.PI), goldMat);
  arch.position.set(1, 0.01, 1);
  arch.rotation.y = Math.PI / 4;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: "#10151d", roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(1, -0.06, 1);
  root.add(ground, atrium, court, arch);

  let rooms = initial;
  let units: Unit[] = [];
  const slabs = new THREE.Group();
  root.add(slabs);
  let hovered: string | null = null;
  let hidden: string | null = null;
  let level: number | null = null;
  const signCache = new Map<string, THREE_NS.CanvasTexture>();

  const signTex = (text: string, bg: string) => {
    const k = `${text}|${bg}`;
    const hit = signCache.get(k);
    if (hit) return hit;
    const c = document.createElement("canvas");
    c.width = 96;
    c.height = 16;
    const g = c.getContext("2d")!;
    g.fillStyle = bg;
    g.fillRect(0, 0, 96, 16);
    g.fillStyle = "#f4f1e9";
    g.font = "bold 10px monospace";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text.toUpperCase().slice(0, 14), 48, 9);
    const t = new THREE.CanvasTexture(c);
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.colorSpace = THREE.SRGBColorSpace;
    signCache.set(k, t);
    return t;
  };

  const build = () => {
    for (const u of units) {
      root.remove(u.group);
      u.mats.forEach((m) => m.dispose());
    }
    slabs.clear();
    units = [];
    const bySlug = new Map(rooms.map((r) => [`${r.x},${r.y}`, r]));
    for (const { slot, slug } of mallSlots(rooms)) {
      const r = slug ? bySlug.get(`${slot.cell[0]},${slot.cell[1]}`) : undefined;
      const fp = unitFootprint(slot).box;
      const y0 = floorY(slot.floor);
      const g = new THREE.Group();
      // gallery slab under upper-floor cells
      if (slot.floor > 0) {
        const s = new THREE.Mesh(box, slate);
        s.scale.set(1, MALL.slab, 1);
        s.position.set(slot.cell[0] + 0.5, y0 - MALL.slab / 2, slot.cell[1] + 0.5);
        slabs.add(s);
      }
      const tier = r ? tierOf(r.netVotes) : 1;
      const h = r ? unitHeight(tier) : 0.18;
      const brand = r?.profile.brand?.primary ?? "#3f4c5e";
      const bodyMat = r ? new THREE.MeshStandardMaterial({ color: new THREE.Color(brand).lerp(new THREE.Color("#f4f1e9"), 0.25), roughness: 0.6, emissive: brand, emissiveIntensity: 0.05 }) : hoardMat;
      const body = new THREE.Mesh(box, bodyMat);
      body.scale.set(fp.x1 - fp.x0, h, fp.z1 - fp.z0);
      body.position.set((fp.x0 + fp.x1) / 2, y0 + h / 2, (fp.z0 + fp.z1) / 2);
      body.userData.slug = r?.slug ?? null;
      g.add(body);
      const mats: THREE_NS.MeshStandardMaterial[] = r ? [bodyMat] : [];
      if (r) {
        // back walls (cutaway: only the walls away from the camera)
        const wall = new THREE.Mesh(box, wallMat);
        wall.scale.set(0.02, h + 0.1, fp.z1 - fp.z0);
        wall.position.set(fp.x0, y0 + (h + 0.1) / 2, (fp.z0 + fp.z1) / 2);
        const wall2 = new THREE.Mesh(box, wallMat);
        wall2.scale.set(fp.x1 - fp.x0, h + 0.1, 0.02);
        wall2.position.set((fp.x0 + fp.x1) / 2, y0 + (h + 0.1) / 2, fp.z0);
        // sign facing the camera above the unit
        const signMat = new THREE.MeshStandardMaterial({ map: signTex(r.profile.name, brand), emissive: "#ffffff", emissiveMap: signTex(r.profile.name, brand), emissiveIntensity: 0.6 });
        mats.push(signMat);
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.15), signMat);
        sign.position.set((fp.x0 + fp.x1) / 2 + 0.2, y0 + h + MALL.signHeight / 2 + 0.02, (fp.z0 + fp.z1) / 2 + 0.2);
        sign.rotation.y = Math.PI / 4;
        sign.userData.slug = r.slug;
        g.add(wall, wall2, sign);
      }
      root.add(g);
      units.push({ slug: r?.slug ?? null, slot, group: g, body, mats, baseEmissive: 0.05 });
    }
    applyVisibility();
    ctx.requestRender();
  };

  const applyVisibility = () => {
    for (const u of units) {
      u.group.visible = u.slug !== hidden;
      const above = level != null && u.slot.floor > level;
      for (const m of u.mats.length ? u.mats : []) {
        m.transparent = above;
        m.opacity = above ? 0.18 : 1;
      }
      if (!u.slug) u.group.visible = u.group.visible && !(level != null && u.slot.floor > level);
    }
    slabs.children.forEach((s) => (s.visible = level == null || s.position.y < levelY(level) + 0.1));
  };

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  build();

  const handle: MallHandle = {
    camera: MALL_CAMERA,
    update(next) {
      rooms = next;
      build();
    },
    pick(x, y) {
      ndc.set(x, y);
      ray.setFromCamera(ndc, ctx.camera);
      const hits = ray.intersectObjects(
        units.filter((u) => u.slug && u.group.visible && !(level != null && u.slot.floor > level)).flatMap((u) => u.group.children),
        false,
      );
      return (hits[0]?.object.userData.slug as string | undefined) ?? null;
    },
    buildingTopY(slug) {
      const r = rooms.find((x) => x.slug === slug);
      if (!r) return null;
      const slot = cellToSlot(r.x, r.y);
      return floorY(slot.floor) + unitHeight(tierOf(r.netVotes)) + MALL.signHeight;
    },
    hover(slug) {
      if (slug === hovered) return;
      hovered = slug;
      for (const u of units) if (u.mats[0]) u.mats[0].emissiveIntensity = u.slug === slug ? 0.45 : u.baseEmissive;
      for (const u of units) u.group.position.y = u.slug === slug ? 0.03 : 0;
      ctx.requestRender();
    },
    focus(slug) {
      hidden = slug;
      applyVisibility();
      ctx.requestRender();
    },
    unfocus() {
      hidden = null;
      applyVisibility();
      ctx.requestRender();
    },
    levels: () => MALL_LEVELS.map((l) => ({ id: l.id, label: l.label })),
    setLevel(id) {
      const l = MALL_LEVELS.find((x) => x.id === id);
      level = l ? (l.id === "tower" ? 99 : l.floor) : null;
      applyVisibility();
      ctx.requestRender();
    },
    levelOf(slug) {
      const r = rooms.find((x) => x.slug === slug);
      if (!r) return null;
      const f = cellToSlot(r.x, r.y).floor;
      return MALL_LEVELS[Math.min(f, MALL_LEVELS.length - 1)].id;
    },
    levelFocus(id) {
      const l = MALL_LEVELS.find((x) => x.id === id);
      return l ? { x: 1, y: levelY(l.floor), z: 1 } : null;
    },
    construct(slug) {
      const u = units.find((x) => x.slug === slug);
      if (!u) return 0;
      const dur = 1600;
      let t = 0;
      u.group.scale.y = 0.01;
      ctx.setAnimating(true);
      const off = ctx.onFrame((dt) => {
        t += dt * 1000;
        const k = Math.min(1, t / dur);
        u.group.scale.y = 0.01 + (1 - Math.pow(1 - k, 3)) * 0.99;
        if (k >= 1) {
          off();
          ctx.setAnimating(false);
        }
      });
      return dur;
    },
    dispose() {
      for (const u of units) u.mats.forEach((m) => m.dispose());
      [navy, slate, wallMat, hoardMat, courtMat, goldMat].forEach((m) => m.dispose());
      signCache.forEach((t) => t.dispose());
      box.dispose();
      ctx.scene.remove(root);
    },
  };
  return handle;
}

import * as THREE from "three";
import { TERRACE, storefrontHeight, type StorefrontInput, type StorefrontOutput } from "@/lib/terraces";
import { emitOf, KIND, Parts, type PBR } from "./parts";

/**
 * Storefront renderer registry. T-2 registers the real storefront units with
 * `registerStorefrontRenderer(fn)`; until then (or if it throws) this clean fallback in the city's
 * look is used: white back wall + dividing walls, warm-lit interior with the room art on the back
 * wall, a glass shopfront, a brand-colour fascia with a crisp canvas sign, premium gold frame,
 * honest SPONSORED badge, available-unit hoardings ("PREMIUM SPOT AVAILABLE" on premium spots).
 */
export type StorefrontKit = {
  THREE: typeof THREE;
  /** the city's shared vertex-colour material (Parts geometry: color + aEmit + aPBR) */
  cityMat: THREE.Material;
  /** shared transparent glass */
  glass: THREE.Material;
  /** crisp text texture (cached) */
  signTexture: (text: string, fg: string, bg: string, opts?: { badge?: boolean }) => { texture: THREE.Texture; aspect: number };
  /** room art texture (cached by URL) */
  image: (url: string) => THREE.Texture;
  requestRender: () => void;
  /** the city's renderer (T-7 materials: getMallMaterials(renderer)) */
  renderer?: THREE.WebGLRenderer;
};
export type StorefrontRenderer = (kit: StorefrontKit, input: StorefrontInput) => StorefrontOutput;

let registered: StorefrontRenderer | null = null;
export function registerStorefrontRenderer(fn: StorefrontRenderer | null) {
  registered = fn;
}
export function storefrontRenderer(): StorefrontRenderer {
  return registered ?? fallbackStorefront;
}

const SATIN: PBR = [0.45, 0.2];
const MATTE: PBR = [0.85, 0];

export const fallbackStorefront: StorefrontRenderer = (kit, input) => {
  const { slot, room, tier } = input;
  const W = slot.width;
  const D = TERRACE.unitDepth;
  const H = TERRACE.levelHeight;
  const h = storefrontHeight(tier);
  const fh = TERRACE.fasciaHeight;
  const gh = h - fh; // opening (glass) height
  const brand = room?.profile.brand?.primary ?? "#F2C06B";
  const pil = 0.08; // dark pilaster between neighbours
  const ow = W - 2 * pil; // opening width
  const p = new Parts();
  const warm = emitOf("#ffd9a0", KIND.window, 1.0);
  const CH = "#262a31";
  // LOCAL frame: u along the wall (-W/2..W/2), z from -D (back) to 0 (opening line), y up from the floor
  // dark facade wall around the opening (pilasters + band above, up to the next level)
  p.box(-W / 2, 0, -0.06, -W / 2 + pil, H, 0, CH, MATTE);
  p.box(W / 2 - pil, 0, -0.06, W / 2, H, 0, CH, MATTE);
  p.box(-W / 2 + pil, gh, -0.06, W / 2 - pil, H, 0, CH, MATTE);
  if (room) {
    // bright interior: floor, light back + side walls, warm ceiling light
    const floorCol = ["#2f6fd6", "#c9a27a", "#f2f2f0", "#9aa3ad"][Math.abs(hash(room.slug)) % 4];
    p.box(-ow / 2, 0, -D, ow / 2, 0.012, -0.06, floorCol, MATTE);
    p.box(-ow / 2, 0, -D, ow / 2, gh, -D + 0.03, "#f4f1ea", MATTE);
    p.box(-ow / 2, 0, -D, -ow / 2 + 0.03, gh, -0.06, "#ece7de", MATTE);
    p.box(ow / 2 - 0.03, 0, -D, ow / 2, gh, -0.06, "#ece7de", MATTE);
    p.box(-ow / 2, gh - 0.02, -D, ow / 2, gh, -0.06, "#fff3d2", SATIN, warm);
    // category props: counter + display tables + shelves
    p.box(-0.25, 0, -D + 0.35, 0.25, 0.13, -D + 0.5, brand, SATIN);
    for (const ux of [-ow / 2 + 0.25, ow / 2 - 0.25]) p.box(ux - 0.14, 0, -0.55, ux + 0.14, 0.1, -0.35, "#f4f5f6", SATIN);
    p.box(-ow / 2 + 0.04, 0.05, -D + 0.04, -ow / 2 + 0.16, gh * 0.75, -0.35, "#b5885c", MATTE);
  } else {
    // closed dark shutter
    p.box(-ow / 2, 0, -0.1, ow / 2, gh, -0.07, slot.premium ? "#1b1e24" : "#3a3f47", MATTE);
    for (let y = 0.08; y < gh; y += 0.08) p.box(-ow / 2, y, -0.072, ow / 2, y + 0.008, -0.068, "#2a2e35", MATTE);
  }
  if (slot.premium === "prime" || slot.premium === "sponsored" || slot.anchor) {
    const g = emitOf("#F2C06B", KIND.led, 1.1);
    p.box(-ow / 2 - 0.02, gh + 0.02, -0.005, ow / 2 + 0.02, gh + fh + 0.02, 0.012, "#F2C06B", SATIN, g);
  }
  const group = new THREE.Group();
  group.name = `storefront-${slot.order}`;
  const body = new THREE.Mesh(p.build(), kit.cityMat);
  body.castShadow = body.receiveShadow = true;
  group.add(body);
  if (room) {
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(ow, gh), kit.glass);
    glass.position.set(0, gh / 2, -0.065);
    glass.renderOrder = 3;
    group.add(glass);
    const aw = Math.min(ow - 0.2, 1.4);
    const art = new THREE.Mesh(new THREE.PlaneGeometry(aw, Math.min(gh - 0.12, aw * 0.6)), new THREE.MeshBasicMaterial({ map: kit.image(room.artUrl), toneMapped: false }));
    art.position.set(0, gh * 0.55, -D + 0.035);
    group.add(art);
  }
  // BIG fascia sign on the dark wall above the opening
  const label = room ? (room.profile.building?.signText ?? room.profile.name) : slot.premium ? "PREMIUM SPOT AVAILABLE" : "AVAILABLE";
  const styles: [string, string][] = [
    [room ? "#ffffff" : "#F2C06B", room ? brand : "#10151d"],
    ["#ffffff", "#10151d"],
    ["#10151d", "#ffffff"],
  ];
  const [fg, bg] = room ? styles[Math.abs(hash(room.slug)) % 3] : [slot.premium ? "#F2C06B" : "#c9ced4", "#10151d"];
  const sign = kit.signTexture(label, fg, bg);
  const sh0 = room ? fh - 0.05 : 0.12;
  const sw = Math.min(ow - 0.05, sh0 * sign.aspect);
  const sh = sw / sign.aspect;
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshBasicMaterial({ map: sign.texture, toneMapped: false, transparent: true }));
  signMesh.position.set(0, gh + fh / 2 + 0.01, 0.015);
  signMesh.renderOrder = 4;
  group.add(signMesh);
  if (slot.premium === "sponsored") {
    const b = kit.signTexture("SPONSORED", "#10151d", "#F2C06B", { badge: true });
    const bh = 0.07;
    const bm = new THREE.Mesh(new THREE.PlaneGeometry(bh * b.aspect, bh), new THREE.MeshBasicMaterial({ map: b.texture, toneMapped: false }));
    bm.position.set(ow / 2 - (bh * b.aspect) / 2, gh + fh + 0.08, 0.016);
    group.add(bm);
  }
  const pick = new THREE.Mesh(new THREE.BoxGeometry(W, h, D), new THREE.MeshBasicMaterial({ visible: false }));
  pick.position.set(0, h / 2, -D / 2);
  group.add(pick);
  // place: local +z (outward) -> slot.facing
  group.position.set(slot.position.x, slot.position.y + 0.012, slot.position.z);
  if (slot.facing === "+x") group.rotation.y = Math.PI / 2;
  group.updateMatrixWorld(true);
  return {
    object: group,
    topY: slot.position.y + h + (slot.premium === "sponsored" ? 0.15 : 0.03),
    pickables: [pick],
    dispose: () =>
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        const mat = m.material as THREE.Material;
        if (mat !== kit.cityMat && mat !== kit.glass) mat.dispose();
      }),
  };
};

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}

/** Default kit helpers (sign textures + images), cached. */
export function createStorefrontKit(cityMat: THREE.Material, requestRender: () => void, anisotropy = 8, renderer?: THREE.WebGLRenderer): StorefrontKit & { dispose: () => void } {
  const glass = new THREE.MeshStandardMaterial({ color: "#d6eef2", transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.1, depthWrite: false });
  const signs = new Map<string, { texture: THREE.Texture; aspect: number }>();
  const images = new Map<string, THREE.Texture>();
  const font = (typeof document !== "undefined" && getComputedStyle(document.body).getPropertyValue("--font-geist-sans").trim()) || "Inter, ui-sans-serif, system-ui, sans-serif";
  return {
    THREE,
    cityMat,
    glass,
    requestRender,
    renderer,
    signTexture(text, fg, bg, opts = {}) {
      const key = [text, fg, bg, opts.badge].join("|");
      const hit = signs.get(key);
      if (hit) return hit;
      const H = 64;
      const c = document.createElement("canvas");
      const g = c.getContext("2d")!;
      const size = opts.badge ? 34 : 40;
      g.font = `800 ${size}px ${font}`;
      const label = text.toUpperCase();
      const w = Math.ceil(g.measureText(label).width) + 36;
      c.width = Math.max(64, w);
      c.height = H;
      g.fillStyle = bg;
      g.beginPath();
      g.roundRect(0, 0, c.width, H, 10);
      g.fill();
      g.font = `800 ${size}px ${font}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillStyle = fg;
      g.fillText(label, c.width / 2, H / 2 + 2);
      const texture = new THREE.CanvasTexture(c);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = anisotropy;
      const out = { texture, aspect: c.width / H };
      signs.set(key, out);
      return out;
    },
    image(url) {
      let t = images.get(url);
      if (!t) {
        t = new THREE.TextureLoader().load(url, () => requestRender());
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = anisotropy;
        images.set(url, t);
      }
      return t;
    },
    dispose() {
      glass.dispose();
      signs.forEach((s) => s.texture.dispose());
      images.forEach((t) => t.dispose());
    },
  };
}


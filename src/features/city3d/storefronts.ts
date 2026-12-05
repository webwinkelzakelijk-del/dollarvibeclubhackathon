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
  const { x0, x1, z0, z1 } = slot.box;
  const y = slot.position.y + 0.012;
  const h = storefrontHeight(tier);
  const fh = TERRACE.fasciaHeight * (slot.anchor || slot.premium ? 1.3 : 1);
  const gh = h - fh; // glass height
  const brand = room?.profile.brand?.primary ?? (slot.premium ? "#F2C06B" : "#9aa3ad");
  const t = 0.025;
  const p = new Parts();
  const warm = emitOf("#ffcf8a", KIND.window, 0.9);
  // floor + back wall + dividing walls
  p.box(x0, y, z0, x1, y + 0.01, z1, room ? "#efe7da" : "#c9ced4", MATTE);
  p.box(x0, y, z0, x1, y + h, z0 + t, "#f4f5f6", MATTE);
  p.box(x0, y, z0, x0 + t, y + h, z1, "#e9ecef", MATTE);
  p.box(x1 - t, y, z0, x1, y + h, z1, "#e9ecef", MATTE);
  // fascia band (brand colour) + LED underline
  p.box(x0, y + gh, z1 - 0.06, x1, y + h, z1, room ? brand : "#2b313a", SATIN);
  p.box(x0, y + gh - 0.012, z1 - 0.004, x1, y + gh, z1 + 0.004, brand, SATIN, emitOf(brand, KIND.led, 1.3));
  if (slot.premium === "prime" || slot.premium === "sponsored" || slot.anchor) {
    // gold frame around the shopfront
    const g = emitOf("#F2C06B", KIND.led, 1.1);
    p.box(x0, y, z1 - 0.01, x0 + 0.03, y + h + 0.02, z1 + 0.012, "#F2C06B", SATIN, g);
    p.box(x1 - 0.03, y, z1 - 0.01, x1, y + h + 0.02, z1 + 0.012, "#F2C06B", SATIN, g);
    p.box(x0, y + h, z1 - 0.01, x1, y + h + 0.025, z1 + 0.012, "#F2C06B", SATIN, g);
  }
  if (room) {
    // counter + shelves, warm interior light
    const cx = (x0 + x1) / 2;
    p.box(cx - 0.22, y, z0 + 0.32, cx + 0.22, y + 0.12, z0 + 0.44, brand, SATIN);
    p.box(x0 + t, y + gh - 0.03, z0 + t, x1 - t, y + gh - 0.02, z1 - 0.06, "#fff3d2", SATIN, warm);
    if (tier >= 3) p.box(x0 + t, y + gh * 0.55, z0 + t, x1 - t, y + gh * 0.55 + 0.03, z0 + 0.35, "#d7dbe0", SATIN); // mezzanine
  } else {
    // hoarding across the opening
    p.box(x0 + t, y, z1 - 0.03, x1 - t, y + gh, z1 - 0.01, slot.premium ? "#10151d" : "#4a5563", MATTE);
  }
  const group = new THREE.Group();
  group.name = `storefront-${slot.order}`;
  const body = new THREE.Mesh(p.build(), kit.cityMat);
  body.castShadow = body.receiveShadow = true;
  group.add(body);
  if (room) {
    const glass = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 - 2 * t, gh, 0.01), kit.glass);
    glass.position.set((x0 + x1) / 2, y + gh / 2, z1 - 0.03);
    glass.renderOrder = 3;
    group.add(glass);
    // the room art on the back wall (the shop's interior)
    const art = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(0.6, x1 - x0 - 0.2), Math.min(0.6, x1 - x0 - 0.2) * 0.75), new THREE.MeshBasicMaterial({ map: kit.image(room.artUrl), toneMapped: false }));
    art.position.set((x0 + x1) / 2, y + gh * 0.52, z0 + t + 0.004);
    group.add(art);
  }
  // fascia sign (camera-readable, on the fascia's front face)
  const label = room ? (room.profile.building?.signText ?? room.profile.name) : slot.premium ? "PREMIUM SPOT AVAILABLE" : "AVAILABLE";
  const sign = kit.signTexture(label, room ? "#ffffff" : slot.premium ? "#F2C06B" : "#d7dbe0", room ? brand : "#2b313a");
  const sw = Math.min(x1 - x0 - 0.06, (fh - 0.025) * sign.aspect);
  const sh = sw / sign.aspect;
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshBasicMaterial({ map: sign.texture, toneMapped: false, transparent: true }));
  signMesh.position.set((x0 + x1) / 2, y + gh + fh / 2, z1 + 0.003);
  signMesh.renderOrder = 4;
  group.add(signMesh);
  if (slot.premium === "sponsored") {
    const b = kit.signTexture("SPONSORED", "#10151d", "#F2C06B", { badge: true });
    const bh = 0.06;
    const bm = new THREE.Mesh(new THREE.PlaneGeometry(bh * b.aspect, bh), new THREE.MeshBasicMaterial({ map: b.texture, toneMapped: false }));
    bm.position.set(x1 - (bh * b.aspect) / 2 - 0.04, y + h + 0.06, z1 + 0.004);
    group.add(bm);
  }
  const pick = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h, z1 - z0), new THREE.MeshBasicMaterial({ visible: false }));
  pick.position.set((x0 + x1) / 2, y + h / 2, (z0 + z1) / 2);
  group.add(pick);
  return {
    object: group,
    topY: y + h + (slot.premium === "sponsored" ? 0.1 : 0.02),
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

/** Default kit helpers (sign textures + images), cached. */
export function createStorefrontKit(cityMat: THREE.Material, requestRender: () => void, anisotropy = 8): StorefrontKit & { dispose: () => void } {
  const glass = new THREE.MeshStandardMaterial({ color: "#d6eef2", transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.1, depthWrite: false });
  const signs = new Map<string, { texture: THREE.Texture; aspect: number }>();
  const images = new Map<string, THREE.Texture>();
  const font = (typeof document !== "undefined" && getComputedStyle(document.body).getPropertyValue("--font-geist-sans").trim()) || "Inter, ui-sans-serif, system-ui, sans-serif";
  return {
    THREE,
    cityMat,
    glass,
    requestRender,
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

import * as THREE from "three";
import { TERRACE, storefrontHeight, type AmenityKind, type StorefrontInput, type StorefrontOutput, type TerraceSlot } from "@/lib/terraces";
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

/**
 * Amenity units on the upper levels (reference: open-front showrooms - car showroom, clinic,
 * bridal / fashion, gym studio). No glass, bright interior, a few large props, navy sign.
 */
const AMENITY: Record<AmenityKind, { label: string; floor: string }> = {
  "car-showroom": { label: "AUTO SHOWROOM", floor: "#d9dde2" },
  clinic: { label: "CLINIC", floor: "#eef3f4" },
  bridal: { label: "BRIDAL", floor: "#f1e6e4" },
  fashion: { label: "FASHION", floor: "#c9a27a" },
  "gym-studio": { label: "FIT STUDIO", floor: "#5e1a25" },
};
export function amenityShowroom(kit: StorefrontKit, slot: TerraceSlot, kind: AmenityKind): StorefrontOutput {
  const W = slot.width;
  const D = TERRACE.unitDepth;
  const H = TERRACE.levelHeight;
  const gh = TERRACE.unitHeight;
  const fh = TERRACE.fasciaHeight;
  const pil = 0.08;
  const ow = W - 2 * pil;
  const p = new Parts();
  const CH = "#262a31";
  const warm = emitOf("#ffe2b8", KIND.window, 1.0);
  p.box(-W / 2, 0, -0.06, -W / 2 + pil, H, 0, CH, MATTE);
  p.box(W / 2 - pil, 0, -0.06, W / 2, H, 0, CH, MATTE);
  p.box(-W / 2 + pil, gh, -0.06, W / 2 - pil, H, 0, CH, MATTE);
  p.box(-ow / 2, 0, -D, ow / 2, 0.012, -0.06, AMENITY[kind].floor, SATIN);
  p.box(-ow / 2, 0, -D, ow / 2, gh, -D + 0.03, "#f4f1ea", MATTE);
  p.box(-ow / 2, gh - 0.02, -D, ow / 2, gh, -0.06, "#fff3d2", SATIN, warm);
  switch (kind) {
    case "car-showroom": {
      for (const [ux, col] of [
        [-ow / 4, "#c8202a"],
        [ow / 4, "#e9ecef"],
      ] as const) {
        p.box(ux - 0.3, 0.04, -0.75, ux + 0.3, 0.13, -0.45, col, [0.25, 0.4]);
        p.box(ux - 0.16, 0.13, -0.72, ux + 0.14, 0.21, -0.48, "#1d2229", [0.1, 0.3]);
        for (const wx of [-0.2, 0.2]) for (const wz of [-0.74, -0.46]) p.box(ux + wx - 0.05, 0.012, -0.012 + wz - 0.02, ux + wx + 0.05, 0.07, wz + 0.01, "#111317", MATTE);
      }
      break;
    }
    case "clinic": {
      p.box(-0.3, 0, -D + 0.25, 0.3, 0.14, -D + 0.42, "#ffffff", SATIN);
      p.box(-0.08, 0.14, -D + 0.43, 0.08, 0.3, -D + 0.45, "#2fb5a8", SATIN, emitOf("#2fb5a8", KIND.led, 1));
      for (let ux = -ow / 2 + 0.25; ux < ow / 2 - 0.15; ux += 0.22) p.box(ux - 0.07, 0, -0.4, ux + 0.07, 0.09, -0.26, "#2fb5a8", MATTE);
      break;
    }
    case "bridal":
    case "fashion":
    case "gym-studio": {
      const n = Math.max(2, Math.floor(ow / 0.3));
      for (let i = 0; i < n; i++) {
        const ux = -ow / 2 + (i + 0.5) * (ow / n);
        if (kind === "gym-studio") {
          p.box(ux - 0.07, 0, -0.7, ux + 0.07, 0.05, -0.44, "#1b1e24", SATIN);
          p.box(ux - 0.06, 0.05, -0.72, ux + 0.06, 0.24, -0.69, "#8a939e", [0.3, 0.6]);
        } else {
          const col = kind === "bridal" ? "#fbfaf7" : ["#2a5bd7", "#b3262d", "#f2c06b", "#1d2229"][i % 4];
          p.geo(new THREE.CylinderGeometry(0.03, 0.09, 0.32, 10).translate(ux, 0.16, -0.6), new THREE.Matrix4(), col, MATTE);
          p.geo(new THREE.SphereGeometry(0.035, 8, 6).translate(ux, 0.37, -0.6), new THREE.Matrix4(), "#e8d3c0", MATTE);
        }
      }
      if (kind !== "gym-studio") p.box(-ow / 2 + 0.04, 0.05, -D + 0.04, ow / 2 - 0.04, gh * 0.8, -D + 0.12, "#b5885c", MATTE);
      break;
    }
  }
  const group = new THREE.Group();
  group.name = `amenity-${kind}`;
  const body = new THREE.Mesh(p.build(), kit.cityMat);
  body.castShadow = body.receiveShadow = true;
  group.add(body);
  const sign = kit.signTexture(AMENITY[kind].label, "#ffffff", "#1c2a4a");
  const sh = fh - 0.08;
  const sw = Math.min(ow - 0.1, sh * sign.aspect);
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(sw, sw / sign.aspect), new THREE.MeshBasicMaterial({ map: sign.texture, toneMapped: false, transparent: true }));
  signMesh.position.set(0, gh + fh / 2 + 0.01, 0.015);
  signMesh.renderOrder = 4;
  group.add(signMesh);
  group.position.set(slot.position.x, slot.position.y + 0.012, slot.position.z);
  if (slot.facing === "+x") group.rotation.y = Math.PI / 2;
  group.updateMatrixWorld(true);
  return {
    object: group,
    topY: slot.position.y + gh + fh,
    dispose: () =>
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        const mat = m.material as THREE.Material;
        if (mat !== kit.cityMat && mat !== kit.glass) mat.dispose();
      }),
  };
}

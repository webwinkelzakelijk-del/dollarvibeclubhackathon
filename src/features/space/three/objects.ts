import * as THREE from "three";

/**
 * Lane N — the code-made 3D asset library (no model files: every object is built from primitives).
 * Local space of one object: origin at its foot (y = 0), FRONT faces +Z, 1 unit = 1 plot cell.
 * Animated objects carry `userData.tick(t, dt)`; glowing parts use unlit, non-tone-mapped
 * materials so a bloom pass makes them shine (and they still read without bloom).
 *
 * Shared by the editor preview (this lane) and, for the world exterior, Lane K's city scene:
 *   import { buildAsset } from "@/features/space/three/objects";
 */

export type AssetCtx = {
  tint: string;
  accent: string;
  label: string;
  /** "low" skips beams/particles/animated vertices. */
  quality?: "low" | "medium" | "high";
};

/* --------------------------------- shared --------------------------------- */

const unitBox = new THREE.BoxGeometry(1, 1, 1);
const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 20);
const unitSphere = new THREE.SphereGeometry(1, 20, 14);
const unitCone = new THREE.ConeGeometry(1, 1, 20, 1, true);
const SHARED_GEO = new Set<THREE.BufferGeometry>([unitBox, unitCyl, unitSphere, unitCone]);

const mats = new Map<string, THREE.Material>();
function cached<T extends THREE.Material>(key: string, make: () => T): T {
  let m = mats.get(key) as T | undefined;
  if (!m) {
    m = make();
    m.userData.shared = true;
    mats.set(key, m);
  }
  return m;
}
/** PBR surface. */
export const std = (color: string, rough = 0.55, metal = 0.1) => cached(`s|${color}|${rough}|${metal}`, () => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
/** Self-lit glow (bloom picks it up). gain > 1 pushes it over the bloom threshold. */
export const glow = (color: string, gain = 1.6) =>
  cached(`g|${color}|${gain}`, () => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(gain), toneMapped: false }));
/** Additive light beam / haze. */
export const beam = (color: string, opacity = 0.16) =>
  cached(`b|${color}|${opacity}`, () => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
const glass = () => cached("glass", () => new THREE.MeshStandardMaterial({ color: "#9cc7e6", roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.42 }));

const DARK = "#1b222c";
const METAL = "#8d99a6";
const WHITE = "#eef0f2";
const GREEN = "#3f8f5a";
const GREEN2 = "#5fae6e";

type V3 = [number, number, number];
function box(g: THREE.Object3D, s: V3, m: THREE.Material, p: V3 = [0, 0, 0], r?: V3): THREE.Mesh {
  const mesh = new THREE.Mesh(unitBox, m);
  mesh.scale.set(...s);
  mesh.position.set(p[0], p[1] + s[1] / 2, p[2]);
  if (r) mesh.rotation.set(...r);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
function cyl(g: THREE.Object3D, r: number, h: number, m: THREE.Material, p: V3 = [0, 0, 0], rot?: V3): THREE.Mesh {
  const mesh = new THREE.Mesh(unitCyl, m);
  mesh.scale.set(r, h, r);
  mesh.position.set(p[0], p[1] + h / 2, p[2]);
  if (rot) mesh.rotation.set(...rot);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
function sph(g: THREE.Object3D, r: number | V3, m: THREE.Material, p: V3 = [0, 0, 0]): THREE.Mesh {
  const mesh = new THREE.Mesh(unitSphere, m);
  if (typeof r === "number") mesh.scale.setScalar(r);
  else mesh.scale.set(...r);
  mesh.position.set(...p);
  mesh.castShadow = true;
  g.add(mesh);
  return mesh;
}
/** Owned geometry (disposed with the object). */
function own(g: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, p: V3 = [0, 0, 0], r?: V3): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(...p);
  if (r) mesh.rotation.set(...r);
  mesh.castShadow = true;
  g.add(mesh);
  return mesh;
}

/** Canvas text texture (sRGB). Owned by the caller's object. */
export function textTexture(text: string, opts: { color: string; bg?: string; w?: number; h?: number; font?: string; glow?: boolean; vertical?: boolean }): THREE.CanvasTexture {
  const w = opts.w ?? 512;
  const h = opts.h ?? 160;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!;
  if (opts.bg) {
    x.fillStyle = opts.bg;
    x.fillRect(0, 0, w, h);
  }
  const t = text || " ";
  x.save();
  if (opts.vertical) {
    x.translate(w / 2, h / 2);
    x.rotate(-Math.PI / 2);
  }
  const span = opts.vertical ? h : w;
  const tall = opts.vertical ? w : h;
  let size = Math.floor(tall * 0.62);
  const family = opts.font ?? "700 {s}px 'Geist', 'Segoe UI', system-ui, sans-serif";
  x.font = family.replace("{s}", String(size));
  while (x.measureText(t).width > span * 0.88 && size > 10) {
    size -= 2;
    x.font = family.replace("{s}", String(size));
  }
  x.textAlign = "center";
  x.textBaseline = "middle";
  if (opts.glow) {
    x.shadowColor = opts.color;
    x.shadowBlur = size * 0.35;
  }
  x.fillStyle = opts.color;
  x.fillText(t, opts.vertical ? 0 : w / 2, opts.vertical ? 0 : h / 2 + size * 0.04);
  if (opts.glow) {
    x.shadowBlur = 0;
    x.fillStyle = "#ffffff";
    x.globalAlpha = 0.55;
    x.fillText(t, opts.vertical ? 0 : w / 2, opts.vertical ? 0 : h / 2 + size * 0.04);
  }
  x.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function textPlane(g: THREE.Object3D, text: string, color: string, w: number, h: number, p: V3, opts: { bg?: string; glow?: boolean; vertical?: boolean; rotY?: number; gain?: number } = {}): THREE.Mesh {
  const tex = textTexture(text, { color, bg: opts.bg, glow: opts.glow, vertical: opts.vertical, w: opts.vertical ? 160 : 512, h: opts.vertical ? 512 : Math.max(96, Math.round((512 * h) / w)) });
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: !opts.bg, toneMapped: false, color: new THREE.Color(1, 1, 1).multiplyScalar(opts.gain ?? 1.25) });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.position.set(...p);
  if (opts.rotY) mesh.rotation.y = opts.rotY;
  g.add(mesh);
  return mesh;
}

const lighten = (hex: string, t: number) => "#" + new THREE.Color(hex).lerp(new THREE.Color("#ffffff"), t).getHexString();
const darken = (hex: string, t: number) => "#" + new THREE.Color(hex).lerp(new THREE.Color("#0b0f15"), t).getHexString();
const tick = (o: THREE.Object3D, fn: (t: number, dt: number) => void) => {
  o.userData.tick = fn;
};

/* -------------------------------- builders -------------------------------- */

type Builder = (c: AssetCtx) => THREE.Group;

const B: Record<string, Builder> = {
  /* Signage */
  "sign.neon": (c) => {
    const g = new THREE.Group();
    const len = Math.max(2, (c.label || "OPEN").length);
    const w = Math.min(0.5, Math.max(0.14, len * 0.045));
    box(g, [w + 0.02, 0.1, 0.008], std(DARK, 0.4, 0.4), [0, -0.05, -0.004]);
    textPlane(g, c.label || "OPEN", lighten(c.tint, 0.15), w, 0.085, [0, 0, 0.002], { glow: true, gain: 1.8 });
    return g;
  },
  "sign.onair": (c) => {
    const g = new THREE.Group();
    const red = c.tint || "#E5322D";
    box(g, [0.24, 0.085, 0.03], std(DARK, 0.4, 0.5), [0, -0.0425, 0.0]);
    box(g, [0.22, 0.068, 0.004], glow(red, 1.9), [0, -0.034, 0.016]);
    const t = textPlane(g, c.label || "ON AIR", "#ffffff", 0.2, 0.06, [0, 0, 0.0185], { gain: 1.6 });
    if (c.quality !== "low") tick(t, (time) => ((t.material as THREE.MeshBasicMaterial).opacity = 0.75 + 0.25 * Math.sin(time * 3)));
    return g;
  },
  "sign.blade": (c) => {
    const g = new THREE.Group();
    box(g, [0.008, 0.008, 0.06], std(METAL, 0.3, 0.8), [0, 0.15, 0.03]);
    box(g, [0.014, 0.3, 0.1], std(DARK, 0.5, 0.3), [0, -0.15, 0.08]);
    box(g, [0.016, 0.3, 0.006], glow(c.tint, 1.7), [0, -0.15, 0.13]);
    textPlane(g, c.label || "SHOP", lighten(c.tint, 0.2), 0.08, 0.27, [0.0085, 0, 0.08], { vertical: true, glow: true, rotY: Math.PI / 2, gain: 1.7 });
    textPlane(g, c.label || "SHOP", lighten(c.tint, 0.2), 0.08, 0.27, [-0.0085, 0, 0.08], { vertical: true, glow: true, rotY: -Math.PI / 2, gain: 1.7 });
    return g;
  },
  "sign.totem": (c) => {
    const g = new THREE.Group();
    box(g, [0.1, 0.02, 0.07], std("#2a313b", 0.6, 0.2));
    box(g, [0.08, 0.34, 0.05], std(DARK, 0.35, 0.4), [0, 0.02, 0]);
    box(g, [0.084, 0.012, 0.054], glow(c.tint, 1.8), [0, 0.33, 0]);
    box(g, [0.006, 0.3, 0.052], glow(c.tint, 1.4), [0.04, 0.03, 0]);
    textPlane(g, c.label || "WELCOME", "#ffffff", 0.06, 0.27, [0, 0.19, 0.0255], { vertical: true, gain: 1.4 });
    textPlane(g, c.label || "WELCOME", lighten(c.tint, 0.3), 0.04, 0.27, [0.0405, 0.19, 0], { vertical: true, rotY: Math.PI / 2, gain: 1.6, glow: true });
    return g;
  },
  "sign.flag": (c) => {
    const g = new THREE.Group();
    cyl(g, 0.004, 0.42, std(METAL, 0.3, 0.9));
    sph(g, 0.007, std("#d9b45a", 0.3, 0.9), [0, 0.425, 0]);
    const geo = new THREE.PlaneGeometry(0.12, 0.075, 10, 3);
    geo.translate(0.06, 0, 0);
    const flag = own(g, geo, cached(`flag|${c.tint}`, () => new THREE.MeshStandardMaterial({ color: c.tint, roughness: 0.8, side: THREE.DoubleSide })), [0.004, 0.37, 0]);
    if (c.quality === "high") {
      const pos = geo.getAttribute("position") as THREE.BufferAttribute;
      const base = Float32Array.from(pos.array as Float32Array);
      tick(flag, (t) => {
        for (let i = 0; i < pos.count; i++) {
          const x = base[i * 3];
          pos.setZ(i, Math.sin(t * 4 + x * 60) * 0.008 * (x / 0.12));
        }
        pos.needsUpdate = true;
      });
    }
    return g;
  },
  "sign.banner": (c) => {
    const g = new THREE.Group();
    box(g, [0.13, 0.006, 0.006], std(METAL, 0.3, 0.8), [0, 0.16, 0.012]);
    box(g, [0.11, 0.33, 0.004], std(c.tint, 0.7, 0.05), [0, -0.17, 0.012]);
    box(g, [0.11, 0.008, 0.005], glow(lighten(c.tint, 0.3), 1.5), [0, -0.17, 0.012]);
    textPlane(g, c.label || "NEW", "#ffffff", 0.08, 0.28, [0, -0.005, 0.0145], { vertical: true, gain: 1.2 });
    return g;
  },
  "sign.holo": (c) => {
    const g = new THREE.Group();
    cyl(g, 0.05, 0.015, std(DARK, 0.3, 0.6));
    cyl(g, 0.04, 0.004, glow(c.tint, 2), [0, 0.015, 0]);
    const rings = new THREE.Group();
    rings.position.y = 0.12;
    g.add(rings);
    const r1 = own(rings, new THREE.TorusGeometry(0.09, 0.004, 8, 64), glow(c.tint, 2));
    const r2 = own(rings, new THREE.TorusGeometry(0.07, 0.003, 8, 48), glow(lighten(c.tint, 0.4), 2));
    r2.rotation.x = Math.PI / 2;
    if (c.quality !== "low") own(g, new THREE.CylinderGeometry(0.04, 0.09, 0.12, 24, 1, true), beam(c.tint, 0.1), [0, 0.075, 0]);
    tick(rings, (t) => {
      r1.rotation.y = t * 0.8;
      r1.rotation.x = Math.sin(t * 0.5) * 0.4;
      r2.rotation.z = t * 1.1;
    });
    return g;
  },

  /* Event */
  "event.stage": (c) => {
    const g = new THREE.Group();
    box(g, [0.34, 0.03, 0.16], std("#232a34", 0.5, 0.3));
    box(g, [0.34, 0.006, 0.004], glow(c.tint, 1.9), [0, 0.022, 0.081]);
    box(g, [0.3, 0.003, 0.12], std("#11161d", 0.25, 0.4), [0, 0.03, 0]);
    const truss = std("#aab4be", 0.3, 0.9);
    box(g, [0.01, 0.22, 0.01], truss, [-0.16, 0.03, -0.06]);
    box(g, [0.01, 0.22, 0.01], truss, [0.16, 0.03, -0.06]);
    box(g, [0.33, 0.012, 0.012], truss, [0, 0.245, -0.06]);
    box(g, [0.29, 0.13, 0.006], glow(darken(c.tint, 0.35), 1.1), [0, 0.08, -0.07]);
    textPlane(g, c.label || "LIVE", "#ffffff", 0.22, 0.06, [0, 0.16, -0.0665], { gain: 1.4 });
    const heads: THREE.Object3D[] = [];
    for (const x of [-0.1, 0, 0.1]) {
      const h = new THREE.Group();
      h.position.set(x, 0.24, -0.05);
      g.add(h);
      cyl(h, 0.012, 0.02, std(DARK, 0.4, 0.6), [0, -0.02, 0]);
      sph(h, 0.008, glow("#fff3d6", 2.4), [0, -0.022, 0.004]);
      if (c.quality !== "low") {
        const cone = own(h, new THREE.ConeGeometry(0.05, 0.2, 20, 1, true), beam(lighten(c.tint, 0.5), 0.09), [0, -0.12, 0.04]);
        cone.rotation.x = -0.35;
      }
      heads.push(h);
    }
    if (c.quality !== "low") tick(g, (t) => heads.forEach((h, i) => (h.rotation.z = Math.sin(t * 0.9 + i * 1.7) * 0.35)));
    return g;
  },
  "event.podium": (c) => {
    const g = new THREE.Group();
    own(g, new THREE.CylinderGeometry(0.022, 0.03, 0.075, 6), std(DARK, 0.4, 0.4), [0, 0.0375, 0]);
    box(g, [0.034, 0.03, 0.004], glow(c.tint, 1.6), [0, 0.035, 0.026], [-0.08, 0, 0]);
    cyl(g, 0.0015, 0.03, std(METAL, 0.3, 0.9), [0.008, 0.075, 0.01], [0.3, 0, 0]);
    return g;
  },
  "event.spot": (c) => {
    const g = new THREE.Group();
    cyl(g, 0.02, 0.01, std(DARK, 0.5, 0.5));
    const head = new THREE.Group();
    head.position.y = 0.05;
    g.add(head);
    box(head, [0.006, 0.04, 0.03], std(METAL, 0.4, 0.8), [0, -0.04, 0]);
    const lamp = cyl(head, 0.016, 0.04, std(DARK, 0.3, 0.7), [0, -0.02, 0]);
    lamp.rotation.x = -0.9;
    sph(head, 0.012, glow(lighten(c.tint, 0.4), 2.6), [0, 0.012, 0.012]);
    if (c.quality !== "low") {
      const cone = own(head, new THREE.ConeGeometry(0.09, 0.6, 24, 1, true), beam(lighten(c.tint, 0.3), 0.07), [0, 0.3, 0.16]);
      cone.rotation.x = Math.PI - 0.55;
    }
    tick(head, (t) => (head.rotation.y = Math.sin(t * 0.7 + c.tint.length) * 0.6));
    return g;
  },
  "event.speaker": () => {
    const g = new THREE.Group();
    const cab = std("#161b22", 0.7, 0.2);
    const cone = std("#2e3640", 0.4, 0.5);
    for (let i = 0; i < 2; i++) {
      box(g, [0.06, 0.055, 0.045], cab, [0, i * 0.058, 0]);
      cyl(g, 0.018, 0.003, cone, [0, i * 0.058 + 0.028, 0.0225], [Math.PI / 2, 0, 0]);
      cyl(g, 0.007, 0.004, cone, [0, i * 0.058 + 0.045, 0.0225], [Math.PI / 2, 0, 0]);
    }
    return g;
  },
  "event.carpet": (c) => {
    const g = new THREE.Group();
    box(g, [0.1, 0.004, 0.34], std(c.tint, 0.9, 0));
    box(g, [0.004, 0.005, 0.34], glow(lighten(c.tint, 0.4), 1.4), [-0.05, 0, 0]);
    box(g, [0.004, 0.005, 0.34], glow(lighten(c.tint, 0.4), 1.4), [0.05, 0, 0]);
    return g;
  },
  "event.balloons": (c) => {
    const g = new THREE.Group();
    const cols = [c.tint, c.accent, "#ffffff"];
    const n = 15;
    for (let i = 0; i < n; i++) {
      const a = (i / (n - 1)) * Math.PI;
      const m = std(cols[i % 3], 0.25, 0.15);
      sph(g, 0.022, m, [Math.cos(a) * -0.14, Math.sin(a) * 0.19 + 0.02, 0]);
      sph(g, 0.018, m, [Math.cos(a + 0.1) * -0.14, Math.sin(a + 0.1) * 0.19 + 0.02, 0.018]);
    }
    return g;
  },
  "event.stanchions": (c) => {
    const g = new THREE.Group();
    const gold = std("#d9b45a", 0.25, 0.95);
    const xs = [-0.12, -0.04, 0.04, 0.12];
    for (const x of xs) {
      cyl(g, 0.008, 0.003, gold, [x, 0, 0]);
      cyl(g, 0.0025, 0.055, gold, [x, 0, 0]);
      sph(g, 0.005, gold, [x, 0.057, 0]);
    }
    for (let i = 0; i < xs.length - 1; i++) {
      const a = new THREE.Vector3(xs[i], 0.05, 0);
      const b = new THREE.Vector3(xs[i + 1], 0.05, 0);
      const mid = a.clone().lerp(b, 0.5).setY(0.032);
      own(g, new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 8, 0.0025, 6), std(c.tint, 0.6, 0));
    }
    return g;
  },

  /* Retail */
  "retail.kiosk": (c) => {
    const g = new THREE.Group();
    box(g, [0.13, 0.06, 0.08], std(WHITE, 0.4, 0.1));
    box(g, [0.13, 0.006, 0.004], glow(c.tint, 1.6), [0, 0.05, 0.041]);
    box(g, [0.008, 0.08, 0.008], std(METAL, 0.3, 0.8), [-0.06, 0.06, -0.03]);
    box(g, [0.008, 0.08, 0.008], std(METAL, 0.3, 0.8), [0.06, 0.06, -0.03]);
    box(g, [0.15, 0.012, 0.1], std(c.tint, 0.5, 0.1), [0, 0.14, 0], [0.12, 0, 0]);
    textPlane(g, c.label || "POP-UP", "#ffffff", 0.12, 0.03, [0, 0.122, 0.052], { bg: darken(c.tint, 0.2), gain: 1.1 });
    return g;
  },
  "retail.pedestal": (c) => {
    const g = new THREE.Group();
    cyl(g, 0.028, 0.07, std(WHITE, 0.3, 0.05));
    cyl(g, 0.03, 0.004, glow(c.tint, 1.8), [0, 0.07, 0]);
    const p = own(g, new THREE.OctahedronGeometry(0.018), std(c.tint, 0.15, 0.6), [0, 0.1, 0]);
    if (c.quality !== "low") own(g, new THREE.CylinderGeometry(0.012, 0.026, 0.03, 16, 1, true), beam(c.tint, 0.18), [0, 0.087, 0]);
    tick(p, (t) => {
      p.rotation.y = t * 1.2;
      p.position.y = 0.1 + Math.sin(t * 2) * 0.004;
    });
    return g;
  },
  "retail.awning": (c) => {
    const g = new THREE.Group();
    const n = 8;
    const w = 0.4 / n;
    for (let i = 0; i < n; i++) box(g, [w, 0.004, 0.1], std(i % 2 ? WHITE : c.tint, 0.8, 0), [-0.2 + w / 2 + i * w, 0, 0.05], [0.42, 0, 0]);
    box(g, [0.4, 0.02, 0.003], std(c.tint, 0.8, 0), [0, -0.058, 0.092]);
    box(g, [0.4, 0.004, 0.004], glow(lighten(c.tint, 0.3), 1.3), [0, -0.06, 0.094]);
    return g;
  },
  "retail.vending": (c) => {
    const g = new THREE.Group();
    box(g, [0.07, 0.13, 0.05], std(c.tint, 0.4, 0.2));
    box(g, [0.045, 0.09, 0.003], glow(lighten(c.tint, 0.55), 1.2), [-0.008, 0.025, 0.026]);
    box(g, [0.012, 0.03, 0.003], std(DARK, 0.3, 0.5), [0.024, 0.07, 0.026]);
    return g;
  },
  "retail.counter": (c) => {
    const g = new THREE.Group();
    box(g, [0.18, 0.055, 0.05], std(c.tint, 0.5, 0.1));
    box(g, [0.19, 0.006, 0.06], std(WHITE, 0.2, 0.1), [0, 0.055, 0]);
    box(g, [0.18, 0.004, 0.003], glow(lighten(c.tint, 0.4), 1.5), [0, 0.01, 0.026]);
    return g;
  },
  "retail.bag": (c) => {
    const g = new THREE.Group();
    box(g, [0.09, 0.1, 0.04], std(c.tint, 0.6, 0.05));
    own(g, new THREE.TorusGeometry(0.022, 0.004, 8, 24, Math.PI), std(darken(c.tint, 0.3), 0.5, 0.1), [0, 0.1, 0]);
    box(g, [0.06, 0.02, 0.002], std(WHITE, 0.6, 0), [0, 0.04, 0.0205]);
    return g;
  },

  /* Nature */
  "nature.planter": (c) => {
    const g = new THREE.Group();
    box(g, [0.07, 0.035, 0.07], std(darken(c.tint, 0.55), 0.7, 0.1));
    box(g, [0.072, 0.004, 0.072], glow(c.tint, 1.2), [0, 0.035, 0]);
    sph(g, [0.035, 0.03, 0.035], std(GREEN, 0.9, 0), [0, 0.06, 0]);
    sph(g, 0.02, std(GREEN2, 0.9, 0), [0.015, 0.08, 0.01]);
    return g;
  },
  "nature.tree": () => {
    const g = new THREE.Group();
    cyl(g, 0.008, 0.1, std("#6b4f3a", 0.9, 0));
    sph(g, 0.055, std(GREEN, 0.9, 0), [0, 0.14, 0]);
    sph(g, 0.04, std(GREEN2, 0.9, 0), [0.03, 0.17, 0.02]);
    sph(g, 0.035, std("#4b9d63", 0.9, 0), [-0.03, 0.12, 0.02]);
    return g;
  },
  "nature.palm": () => {
    const g = new THREE.Group();
    const trunk = std("#8a6a4c", 0.9, 0);
    for (let i = 0; i < 6; i++) cyl(g, 0.009 - i * 0.0007, 0.04, trunk, [i * 0.004, i * 0.038, 0], [0, 0, -0.08]);
    const leaf = cached("palm-leaf", () => new THREE.MeshStandardMaterial({ color: "#3f9a5a", roughness: 0.8, side: THREE.DoubleSide }));
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const geo = new THREE.PlaneGeometry(0.11, 0.025);
      geo.translate(0.055, 0, 0);
      const m = own(g, geo, leaf, [0.024, 0.235, 0]);
      m.rotation.set(Math.PI / 2 - 0.5, 0, a, "YXZ");
      m.rotation.y = a;
      m.rotation.z = -0.45;
    }
    return g;
  },
  "nature.hedge": () => {
    const g = new THREE.Group();
    box(g, [0.24, 0.05, 0.045], std("#3c7d4f", 0.95, 0));
    for (let i = 0; i < 6; i++) sph(g, [0.024, 0.016, 0.024], std(GREEN2, 0.95, 0), [-0.1 + i * 0.04, 0.05, 0]);
    return g;
  },
  "nature.flowers": (c) => {
    const g = new THREE.Group();
    box(g, [0.16, 0.015, 0.07], std("#4a3a2e", 0.95, 0));
    const cols = [c.tint, c.accent, "#ffffff", lighten(c.tint, 0.4)];
    for (let i = 0; i < 14; i++) {
      const x = -0.07 + (i % 7) * 0.023;
      const z = i < 7 ? -0.015 : 0.017;
      cyl(g, 0.0012, 0.02, std(GREEN, 0.9, 0), [x, 0.015, z]);
      sph(g, 0.0065, std(cols[i % 4], 0.6, 0), [x, 0.037, z]);
    }
    return g;
  },

  /* Furniture */
  "furn.bench": (c) => {
    const g = new THREE.Group();
    const wood = std("#a67a52", 0.7, 0);
    for (let i = 0; i < 3; i++) box(g, [0.12, 0.004, 0.009], wood, [0, 0.022, -0.012 + i * 0.012]);
    box(g, [0.12, 0.016, 0.004], wood, [0, 0.03, -0.02], [-0.2, 0, 0]);
    const leg = std(c.tint ?? METAL, 0.4, 0.6);
    box(g, [0.006, 0.022, 0.03], leg, [-0.05, 0, 0]);
    box(g, [0.006, 0.022, 0.03], leg, [0.05, 0, 0]);
    return g;
  },
  "furn.cafe": (c) => {
    const g = new THREE.Group();
    cyl(g, 0.022, 0.003, std(WHITE, 0.3, 0.1), [0, 0.035, 0]);
    cyl(g, 0.003, 0.035, std(METAL, 0.3, 0.8));
    for (const s of [-1, 1]) {
      const seat = std(c.tint, 0.6, 0.05);
      box(g, [0.022, 0.003, 0.022], seat, [s * 0.04, 0.02, 0]);
      box(g, [0.003, 0.022, 0.022], seat, [s * 0.052, 0.02, 0]);
      box(g, [0.002, 0.02, 0.002], std(METAL, 0.3, 0.8), [s * 0.04, 0, 0]);
    }
    cyl(g, 0.002, 0.11, std(METAL, 0.3, 0.8));
    own(g, new THREE.ConeGeometry(0.075, 0.03, 12, 1, true), cached(`umb|${c.tint}`, () => new THREE.MeshStandardMaterial({ color: c.tint, roughness: 0.7, side: THREE.DoubleSide })), [0, 0.115, 0]);
    return g;
  },
  "furn.lounge": (c) => {
    const g = new THREE.Group();
    for (const x of [-0.04, 0.04]) {
      box(g, [0.035, 0.008, 0.07], std(WHITE, 0.5, 0.1), [x, 0.012, 0.005]);
      box(g, [0.035, 0.006, 0.03], std(c.tint, 0.7, 0), [x, 0.022, -0.03], [-0.6, 0, 0]);
    }
    cyl(g, 0.002, 0.08, std(METAL, 0.3, 0.8), [0, 0, -0.02]);
    own(g, new THREE.ConeGeometry(0.06, 0.02, 10, 1, true), cached(`umb|${c.accent}`, () => new THREE.MeshStandardMaterial({ color: c.accent, roughness: 0.7, side: THREE.DoubleSide })), [0, 0.088, -0.02]);
    return g;
  },
  "furn.bikes": () => {
    const g = new THREE.Group();
    const m = std(METAL, 0.3, 0.9);
    for (let i = 0; i < 4; i++) own(g, new THREE.TorusGeometry(0.016, 0.002, 6, 16, Math.PI), m, [-0.05 + i * 0.033, 0, 0]);
    return g;
  },

  /* Tech */
  "tech.pod": (c) => {
    const g = new THREE.Group();
    const craft = new THREE.Group();
    craft.position.y = 0.05;
    g.add(craft);
    sph(craft, [0.07, 0.024, 0.04], std(c.tint, 0.25, 0.6));
    sph(craft, [0.035, 0.022, 0.03], glass(), [0.012, 0.014, 0]);
    box(craft, [0.1, 0.004, 0.012], std(DARK, 0.3, 0.7), [-0.01, -0.003, 0.03]);
    box(craft, [0.1, 0.004, 0.012], std(DARK, 0.3, 0.7), [-0.01, -0.003, -0.03]);
    sph(craft, [0.006, 0.006, 0.02], glow("#ffffff", 2.2), [0.07, 0, 0]);
    sph(craft, [0.005, 0.01, 0.025], glow(lighten(c.tint, 0.3), 2.4), [-0.07, 0, 0]);
    const ring = own(craft, new THREE.TorusGeometry(0.035, 0.003, 6, 32), glow(c.tint, 2.2), [0, -0.022, 0], [Math.PI / 2, 0, 0]);
    if (c.quality !== "low") own(g, new THREE.CylinderGeometry(0.03, 0.05, 0.05, 20, 1, true), beam(c.tint, 0.12), [0, 0.022, 0]);
    tick(craft, (t) => {
      craft.position.y = 0.05 + Math.sin(t * 1.6) * 0.008;
      craft.rotation.z = Math.sin(t * 1.1) * 0.03;
      ring.scale.setScalar(1 + Math.sin(t * 3) * 0.06);
    });
    return g;
  },
  "tech.pad": (c) => {
    const g = new THREE.Group();
    cyl(g, 0.13, 0.008, std("#232a34", 0.6, 0.3));
    own(g, new THREE.RingGeometry(0.1, 0.106, 48), glow(c.tint, 2), [0, 0.0085, 0], [-Math.PI / 2, 0, 0]);
    own(g, new THREE.RingGeometry(0.05, 0.054, 32), glow(lighten(c.tint, 0.4), 1.6), [0, 0.0085, 0], [-Math.PI / 2, 0, 0]);
    const lights: THREE.Mesh[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      lights.push(sph(g, 0.005, glow(c.tint, 2.4), [Math.cos(a) * 0.12, 0.01, Math.sin(a) * 0.12]));
    }
    if (c.quality !== "low") tick(g, (t) => lights.forEach((l, i) => l.scale.setScalar(0.004 + 0.003 * Math.max(0, Math.sin(t * 4 - i * 0.8)))));
    return g;
  },
  "tech.drone": (c) => {
    const g = new THREE.Group();
    const d = new THREE.Group();
    d.position.y = 0.04;
    g.add(d);
    box(d, [0.03, 0.01, 0.03], std(DARK, 0.3, 0.6));
    const rotors: THREE.Mesh[] = [];
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as [number, number][]) {
      box(d, [0.03, 0.003, 0.003], std(METAL, 0.3, 0.8), [x * 0.016, 0.004, z * 0.016], [0, (x * z * Math.PI) / 4, 0]);
      rotors.push(cyl(d, 0.012, 0.001, beam("#dfe8f2", 0.35), [x * 0.026, 0.008, z * 0.026]));
    }
    sph(d, 0.004, glow(c.tint, 2.4), [0, -0.006, 0.014]);
    tick(d, (t) => {
      d.position.y = 0.04 + Math.sin(t * 2.2) * 0.006;
      d.rotation.y = t * 0.3;
    });
    return g;
  },
  "tech.dish": () => {
    const g = new THREE.Group();
    cyl(g, 0.012, 0.05, std(METAL, 0.4, 0.8));
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 10; i++) pts.push(new THREE.Vector2((i / 10) * 0.05, ((i / 10) ** 2) * 0.02));
    const dish = own(g, new THREE.LatheGeometry(pts, 24), cached("dish", () => new THREE.MeshStandardMaterial({ color: WHITE, roughness: 0.35, metalness: 0.3, side: THREE.DoubleSide })), [0, 0.06, 0]);
    dish.rotation.x = -0.8;
    cyl(g, 0.002, 0.04, std(METAL, 0.3, 0.8), [0, 0.065, 0.012], [-0.8, 0, 0]);
    return g;
  },
  "tech.antenna": (c) => {
    const g = new THREE.Group();
    const m = std("#c9d1d9", 0.3, 0.9);
    cyl(g, 0.005, 0.38, m);
    for (const y of [0.12, 0.2, 0.27]) box(g, [0.05 - y * 0.08, 0.003, 0.003], m, [0, y, 0]);
    const b = sph(g, 0.009, glow(c.tint || "#ff4b4b", 2.6), [0, 0.39, 0]);
    tick(b, (t) => b.scale.setScalar(0.006 + 0.005 * (Math.sin(t * 3) > 0.3 ? 1 : 0.2)));
    return g;
  },
  "tech.solar": () => {
    const g = new THREE.Group();
    const panel = std("#1c3556", 0.2, 0.6);
    for (let i = 0; i < 3; i++) {
      box(g, [0.07, 0.003, 0.12], panel, [-0.08 + i * 0.08, 0.02, 0], [0, 0, 0.35]);
      box(g, [0.004, 0.02, 0.004], std(METAL, 0.3, 0.8), [-0.08 + i * 0.08, 0, 0]);
    }
    return g;
  },
  "tech.charger": (c) => {
    const g = new THREE.Group();
    box(g, [0.03, 0.1, 0.025], std(WHITE, 0.35, 0.1));
    box(g, [0.004, 0.08, 0.026], glow(c.tint, 1.8), [0.015, 0.01, 0]);
    box(g, [0.018, 0.022, 0.002], glow(lighten(c.tint, 0.5), 1.1), [0, 0.065, 0.0135]);
    return g;
  },
  "tech.robot": (c) => {
    const g = new THREE.Group();
    const bot = new THREE.Group();
    g.add(bot);
    sph(bot, [0.022, 0.035, 0.022], std(WHITE, 0.3, 0.2), [0, 0.04, 0]);
    sph(bot, 0.018, std(WHITE, 0.3, 0.2), [0, 0.088, 0]);
    box(bot, [0.026, 0.008, 0.004], glow(c.tint, 2.2), [0, 0.086, 0.016]);
    cyl(bot, 0.024, 0.006, glow(c.tint, 1.6), [0, 0.004, 0]);
    tick(bot, (t) => {
      bot.rotation.y = Math.sin(t * 0.8) * 0.5;
      bot.position.y = Math.abs(Math.sin(t * 2)) * 0.004;
    });
    return g;
  },

  /* Lighting */
  "light.lamp": (c) => {
    const g = new THREE.Group();
    const m = std("#2b333d", 0.4, 0.7);
    cyl(g, 0.004, 0.24, m);
    box(g, [0.04, 0.004, 0.006], m, [0.018, 0.236, 0]);
    box(g, [0.022, 0.004, 0.012], glow(lighten(c.tint, 0.6), 2.2), [0.03, 0.232, 0]);
    if (c.quality !== "low") own(g, new THREE.ConeGeometry(0.05, 0.23, 18, 1, true), beam(lighten(c.tint, 0.6), 0.06), [0.03, 0.115, 0]);
    return g;
  },
  "light.bollard": (c) => {
    const g = new THREE.Group();
    cyl(g, 0.012, 0.055, std("#2b333d", 0.4, 0.6));
    cyl(g, 0.0125, 0.008, glow(c.tint, 2.2), [0, 0.042, 0]);
    return g;
  },
  "light.string": (c) => {
    const g = new THREE.Group();
    const m = std("#2b333d", 0.4, 0.7);
    cyl(g, 0.003, 0.16, m, [-0.2, 0, 0]);
    cyl(g, 0.003, 0.16, m, [0.2, 0, 0]);
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.2, 0.155, 0), new THREE.Vector3(0, 0.08, 0), new THREE.Vector3(0.2, 0.155, 0));
    own(g, new THREE.TubeGeometry(curve, 20, 0.0012, 4), std(DARK, 0.6, 0));
    const bulbs: THREE.Mesh[] = [];
    for (let i = 1; i < 12; i++) {
      const p = curve.getPoint(i / 12);
      bulbs.push(sph(g, 0.0055, glow(lighten(c.tint, 0.3), 2.4), [p.x, p.y - 0.008, p.z]));
    }
    if (c.quality === "high") tick(g, (t) => bulbs.forEach((b, i) => b.scale.setScalar(0.0045 + 0.0015 * Math.sin(t * 2 + i))));
    return g;
  },
  "light.beacon": (c) => {
    const g = new THREE.Group();
    cyl(g, 0.006, 0.09, std("#c9d1d9", 0.3, 0.9));
    const s = sph(g, 0.016, glow(c.tint, 2.6), [0, 0.1, 0]);
    const halo = c.quality !== "low" ? sph(g, 0.04, beam(c.tint, 0.12), [0, 0.1, 0]) : null;
    tick(s, (t) => {
      const k = 0.6 + 0.4 * Math.sin(t * 2.4);
      s.scale.setScalar(0.012 + 0.006 * k);
      halo?.scale.setScalar(0.03 + 0.02 * k);
    });
    return g;
  },
  "light.pillar": (c) => {
    const g = new THREE.Group();
    cyl(g, 0.026, 0.012, std("#2b333d", 0.4, 0.6));
    cyl(g, 0.018, 0.28, glass(), [0, 0.012, 0]);
    cyl(g, 0.008, 0.27, glow(c.tint, 2), [0, 0.016, 0]);
    cyl(g, 0.022, 0.01, std("#2b333d", 0.4, 0.6), [0, 0.29, 0]);
    return g;
  },
  "light.laser": (c) => {
    const g = new THREE.Group();
    box(g, [0.06, 0.02, 0.04], std(DARK, 0.3, 0.6));
    sph(g, 0.008, glow(c.tint, 2.8), [0, 0.022, 0]);
    if (c.quality === "low") return g;
    const fan = new THREE.Group();
    fan.position.y = 0.022;
    g.add(fan);
    const beams: THREE.Mesh[] = [];
    for (let i = 0; i < 7; i++) {
      const geo = new THREE.BoxGeometry(0.002, 0.6, 0.002);
      geo.translate(0, 0.3, 0);
      const m = own(fan, geo, beam(i % 2 ? c.tint : lighten(c.tint, 0.5), 0.55));
      beams.push(m);
    }
    tick(fan, (t) =>
      beams.forEach((b, i) => {
        b.rotation.z = ((i - 3) / 3) * 0.7 + Math.sin(t * 0.9) * 0.35;
        b.rotation.x = Math.sin(t * 0.6 + i) * 0.25;
      }),
    );
    return g;
  },

  /* Art */
  "art.sculpture": (c) => {
    const g = new THREE.Group();
    box(g, [0.06, 0.03, 0.06], std("#e8e5df", 0.5, 0.05));
    const k = own(g, new THREE.TorusKnotGeometry(0.03, 0.008, 80, 10, 2, 3), std(c.tint, 0.15, 0.95), [0, 0.085, 0]);
    tick(k, (t) => (k.rotation.y = t * 0.4));
    return g;
  },
  "art.fountain": (c) => {
    const g = new THREE.Group();
    own(g, new THREE.TorusGeometry(0.07, 0.012, 10, 40), std("#e8e5df", 0.5, 0.05), [0, 0.012, 0], [Math.PI / 2, 0, 0]);
    cyl(g, 0.068, 0.006, cached("water", () => new THREE.MeshStandardMaterial({ color: "#4fa9d6", roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.85 })), [0, 0.006, 0]);
    own(g, new THREE.RingGeometry(0.066, 0.07, 40), glow(c.tint, 1.8), [0, 0.0135, 0], [-Math.PI / 2, 0, 0]);
    cyl(g, 0.01, 0.04, std("#e8e5df", 0.5, 0.05));
    if (c.quality !== "low") {
      const jet = own(g, new THREE.CylinderGeometry(0.004, 0.012, 0.08, 10, 1, true), beam("#bfe6ff", 0.5), [0, 0.08, 0]);
      tick(jet, (t) => (jet.scale.y = 0.85 + 0.15 * Math.sin(t * 5)));
    }
    return g;
  },
  "art.cube": (c) => {
    const g = new THREE.Group();
    cyl(g, 0.03, 0.06, std(DARK, 0.4, 0.5));
    const cube = new THREE.Group();
    cube.position.y = 0.12;
    g.add(cube);
    const tex = textTexture(c.label || "★", { color: "#ffffff", bg: darken(c.tint, 0.15), w: 256, h: 256, glow: true });
    const m = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: new THREE.Color(1.3, 1.3, 1.3) });
    own(cube, new THREE.BoxGeometry(0.07, 0.07, 0.07), m);
    own(cube, new THREE.BoxGeometry(0.074, 0.074, 0.074), beam(c.tint, 0.15));
    tick(cube, (t) => {
      cube.rotation.y = t * 0.6;
      cube.position.y = 0.12 + Math.sin(t * 1.4) * 0.006;
    });
    return g;
  },
  "art.arch": (c) => {
    const g = new THREE.Group();
    box(g, [0.24, 0.012, 0.05], std("#e8e5df", 0.5, 0.05));
    own(g, new THREE.TorusGeometry(0.1, 0.012, 12, 48, Math.PI), std(c.tint || "#F2C06B", 0.2, 0.95), [0, 0.012, 0]);
    own(g, new THREE.TorusGeometry(0.1, 0.003, 6, 48, Math.PI), glow(lighten(c.tint, 0.4), 1.8), [0, 0.012, 0.013]);
    return g;
  },
  "art.mural": (c) => {
    const g = new THREE.Group();
    const cv = document.createElement("canvas");
    cv.width = 384;
    cv.height = 256;
    const x = cv.getContext("2d")!;
    const grad = x.createLinearGradient(0, 0, 384, 256);
    grad.addColorStop(0, darken(c.tint, 0.5));
    grad.addColorStop(1, darken(c.accent, 0.4));
    x.fillStyle = grad;
    x.fillRect(0, 0, 384, 256);
    for (let i = 0; i < 9; i++) {
      x.strokeStyle = i % 3 === 0 ? c.tint : i % 3 === 1 ? c.accent : "#ffffff";
      x.globalAlpha = 0.85;
      x.lineWidth = 10 + (i % 4) * 6;
      x.beginPath();
      x.arc(60 + i * 40, 230 - (i % 2) * 40, 60 + i * 12, Math.PI * 1.05, Math.PI * 1.75);
      x.stroke();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    own(g, new THREE.PlaneGeometry(0.3, 0.2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }), [0, 0, 0.002]);
    box(g, [0.31, 0.004, 0.006], glow(c.tint, 1.4), [0, -0.102, 0.003]);
    return g;
  },
};

/** Placeholder for unknown / loading assets: a translucent box of the asset's size. */
export function placeholder(size: [number, number, number], color = "#72C6BD"): THREE.Group {
  const g = new THREE.Group();
  box(g, size, cached(`ph|${color}`, () => new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.35, roughness: 0.4 })));
  return g;
}

export const hasCodeBuilder = (id: string) => id in B;

/** Build a code-made asset. Returns null for ids that are not code-made (kit / custom). */
export function buildAsset(id: string, ctx: AssetCtx): THREE.Group | null {
  const fn = B[id];
  if (!fn) return null;
  const g = fn(ctx);
  g.name = id;
  return g;
}

/** Advance every animated part under `root`. */
export function tickTree(root: THREE.Object3D, t: number, dt: number) {
  root.traverse((o) => {
    const f = o.userData.tick as ((t: number, dt: number) => void) | undefined;
    if (f) f(t, dt);
  });
}

/** Dispose owned geometry, textures and per-object materials (shared cached materials stay). */
export function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (m.userData.kitShared) return;
    if (!SHARED_GEO.has(m.geometry)) m.geometry.dispose();
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      if (mat.userData.shared) continue;
      (mat as THREE.MeshBasicMaterial).map?.dispose();
      mat.dispose();
    }
  });
}

/** Free the shared material cache (when the last scene using it goes away). */
export function disposeShared() {
  for (const m of mats.values()) m.dispose();
  mats.clear();
}

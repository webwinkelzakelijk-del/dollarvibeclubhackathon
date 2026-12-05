import type * as THREE_NS from "three";

/**
 * MALL-2 — tiny low-poly props that give each unit type a readable silhouette in the 640 pipeline
 * (a few boxes each, palette materials). Local frame: origin at the prop's foot, front faces +Z.
 */
export type PropCtx = {
  THREE: typeof THREE_NS;
  mat: (name: string) => THREE_NS.Material;
  brand: (hex: string, emissive?: boolean) => THREE_NS.Material;
  primary: string;
  accent: string;
};

type Builder = (c: PropCtx) => THREE_NS.Group;

function box(c: PropCtx, g: THREE_NS.Group, s: [number, number, number], m: THREE_NS.Material, p: [number, number, number] = [0, 0, 0]) {
  const mesh = new c.THREE.Mesh(new c.THREE.BoxGeometry(...s), m);
  mesh.position.set(p[0], p[1] + s[1] / 2, p[2]);
  mesh.castShadow = true;
  g.add(mesh);
  return mesh;
}

const P: Record<string, Builder> = {
  display: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.16, 0.06, 0.08], c.mat("floor"));
    box(c, g, [0.16, 0.005, 0.08], c.brand(c.primary, true), [0, 0.06, 0]);
    box(c, g, [0.03, 0.04, 0.03], c.brand(c.accent), [-0.04, 0.065, 0]);
    box(c, g, [0.03, 0.05, 0.03], c.brand(c.primary), [0.03, 0.065, 0]);
    return g;
  },
  plant: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.05, 0.04, 0.05], c.mat("wall"));
    box(c, g, [0.06, 0.07, 0.06], c.mat("plant"), [0, 0.04, 0]);
    return g;
  },
  reception: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.22, 0.07, 0.06], c.brand(c.primary));
    box(c, g, [0.23, 0.008, 0.07], c.mat("light"), [0, 0.07, 0]);
    box(c, g, [0.04, 0.03, 0.005], c.mat("screen"), [0.06, 0.078, -0.01]);
    return g;
  },
  phone: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.05, 0.06, 0.04], c.mat("navy"));
    box(c, g, [0.03, 0.02, 0.005], c.brand(c.primary, true), [0, 0.035, 0.021]);
    return g;
  },
  desk: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.18, 0.005, 0.08], c.mat("light"), [0, 0.055, 0]);
    box(c, g, [0.01, 0.055, 0.07], c.mat("steel"), [-0.08, 0, 0]);
    box(c, g, [0.01, 0.055, 0.07], c.mat("steel"), [0.08, 0, 0]);
    box(c, g, [0.06, 0.04, 0.005], c.mat("screen"), [0, 0.06, -0.02]);
    return g;
  },
  camera: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.006, 0.09, 0.006], c.mat("steel"));
    box(c, g, [0.04, 0.025, 0.03], c.mat("navy"), [0, 0.09, 0]);
    box(c, g, [0.012, 0.012, 0.02], c.brand(c.primary, true), [0, 0.096, 0.022]);
    return g;
  },
  softbox: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.006, 0.12, 0.006], c.mat("steel"));
    box(c, g, [0.06, 0.05, 0.02], c.mat("light"), [0, 0.11, 0]);
    return g;
  },
  ringlight: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.006, 0.1, 0.006], c.mat("steel"));
    const ring = new c.THREE.Mesh(new c.THREE.TorusGeometry(0.03, 0.006, 4, 12), c.mat("light"));
    ring.position.y = 0.13;
    g.add(ring);
    return g;
  },
  rack: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.07, 0.16, 0.06], c.mat("navy"));
    for (let i = 0; i < 4; i++) box(c, g, [0.05, 0.006, 0.002], i % 2 ? c.mat("screen") : c.brand(c.primary, true), [0, 0.03 + i * 0.03, 0.031]);
    return g;
  },
  rack2: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.07, 0.12, 0.06], c.mat("navy"));
    for (let i = 0; i < 3; i++) box(c, g, [0.05, 0.006, 0.002], c.mat("screen"), [0, 0.03 + i * 0.03, 0.031]);
    return g;
  },
  deploy: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.1, 0.004, 0.1], c.brand(c.primary, true));
    box(c, g, [0.02, 0.09, 0.02], c.mat("light"), [0, 0, 0]);
    box(c, g, [0.04, 0.02, 0.04], c.brand(c.primary), [0, 0.09, 0]);
    return g;
  },
  treadmill: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.06, 0.02, 0.14], c.mat("navy"));
    box(c, g, [0.06, 0.06, 0.01], c.mat("steel"), [0, 0.02, -0.065]);
    box(c, g, [0.05, 0.02, 0.005], c.brand(c.primary, true), [0, 0.07, -0.06]);
    return g;
  },
  weights: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.14, 0.05, 0.03], c.mat("steel"));
    for (let i = 0; i < 4; i++) box(c, g, [0.025, 0.025, 0.025], i % 2 ? c.brand(c.primary) : c.mat("navy"), [-0.05 + i * 0.033, 0.05, 0]);
    return g;
  },
  bench: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.12, 0.03, 0.04], c.brand(c.accent));
    box(c, g, [0.015, 0.08, 0.015], c.mat("steel"), [-0.05, 0, -0.03]);
    box(c, g, [0.015, 0.08, 0.015], c.mat("steel"), [0.05, 0, -0.03]);
    box(c, g, [0.12, 0.006, 0.006], c.mat("steel"), [0, 0.08, -0.03]);
    return g;
  },
  cafetable: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.006, 0.05, 0.006], c.mat("steel"));
    box(c, g, [0.06, 0.005, 0.06], c.mat("light"), [0, 0.05, 0]);
    box(c, g, [0.03, 0.03, 0.03], c.brand(c.primary), [-0.05, 0, 0]);
    box(c, g, [0.03, 0.03, 0.03], c.brand(c.primary), [0.05, 0, 0]);
    return g;
  },
  aframe: (c) => {
    const g = new c.THREE.Group();
    const m = new c.THREE.Mesh(new c.THREE.BoxGeometry(0.05, 0.07, 0.006), c.mat("navy"));
    m.position.set(0, 0.035, 0);
    m.rotation.x = -0.25;
    g.add(m);
    box(c, g, [0.035, 0.03, 0.002], c.brand(c.primary, true), [0, 0.025, 0.012]);
    return g;
  },
  shelf: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.14, 0.16, 0.04], c.mat("wood"));
    for (let i = 0; i < 3; i++) box(c, g, [0.12, 0.035, 0.005], i % 2 ? c.brand(c.primary) : c.brand(c.accent), [0, 0.02 + i * 0.048, 0.021]);
    return g;
  },
  lectern: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.04, 0.07, 0.04], c.mat("wood"));
    box(c, g, [0.05, 0.005, 0.04], c.mat("light"), [0, 0.07, 0]);
    return g;
  },
  globe: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.02, 0.04, 0.02], c.mat("wood"));
    const s = new c.THREE.Mesh(new c.THREE.IcosahedronGeometry(0.03, 0), c.mat("screen"));
    s.position.y = 0.07;
    g.add(s);
    return g;
  },
  sofa: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.16, 0.03, 0.06], c.brand(c.primary));
    box(c, g, [0.16, 0.04, 0.015], c.brand(c.primary), [0, 0.03, -0.022]);
    box(c, g, [0.015, 0.03, 0.06], c.brand(c.primary), [-0.072, 0.03, 0]);
    box(c, g, [0.015, 0.03, 0.06], c.brand(c.primary), [0.072, 0.03, 0]);
    return g;
  },
  neonvibe: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.1, 0.03, 0.006], c.brand(c.primary, true), [0, 0.09, 0]);
    box(c, g, [0.006, 0.09, 0.006], c.mat("steel"));
    return g;
  },
  dj: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.1, 0.06, 0.05], c.mat("navy"));
    box(c, g, [0.03, 0.004, 0.03], c.brand(c.primary, true), [-0.025, 0.06, 0]);
    box(c, g, [0.03, 0.004, 0.03], c.mat("screen"), [0.025, 0.06, 0]);
    return g;
  },
  canvas: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.006, 0.1, 0.006], c.mat("wood"));
    box(c, g, [0.08, 0.06, 0.006], c.brand(c.primary), [0, 0.06, 0.006]);
    return g;
  },
  easel: (c) => {
    const g = new c.THREE.Group();
    box(c, g, [0.006, 0.11, 0.006], c.mat("wood"), [-0.02, 0, 0]);
    box(c, g, [0.006, 0.11, 0.006], c.mat("wood"), [0.02, 0, 0]);
    box(c, g, [0.07, 0.05, 0.005], c.mat("light"), [0, 0.06, 0.006]);
    box(c, g, [0.03, 0.02, 0.002], c.brand(c.primary), [0, 0.07, 0.01]);
    return g;
  },
};

export function buildProp(id: string, c: PropCtx): THREE_NS.Group | null {
  const fn = P[id];
  return fn ? fn(c) : null;
}

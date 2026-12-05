import * as THREE from "three";
import { KIT } from "@/lib/city3d";

/**
 * Lane K — building FX:
 *  - Construction: live "new neighbour" build (~3.5 s): glowing lot pulse -> holographic wireframe
 *    rising floor by floor -> the solid building materialises bottom-up (clip plane) with a light
 *    beam + rising particles -> flash. Low quality: a quick 0.8 s reveal. Skippable.
 *  - Reveal: floors rising when votes cross a tier (clip from old to new height).
 *  - Hover: lifted copy + thick brand-colour rim.
 */
const H = KIT.blockSize / 2;

/** Clone every material of `group` with a clipping plane (temporary per-building copy). */
export function withClip(group: THREE.Object3D, plane: THREE.Plane): THREE.Material[] {
  const owned: THREE.Material[] = [];
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const clone = (x: THREE.Material) => {
      const c = x.clone();
      c.clippingPlanes = [plane];
      c.clipShadows = true;
      owned.push(c);
      return c;
    };
    m.material = Array.isArray(m.material) ? m.material.map(clone) : clone(m.material);
  });
  return owned;
}

function additive(color: THREE.ColorRepresentation, opacity = 1) {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
}

export class Construction {
  readonly group = new THREE.Group();
  t = 0;
  done = false;
  private plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
  private owned: THREE.Material[] = [];
  private geos: THREE.BufferGeometry[] = [];
  private lot: THREE.Mesh;
  private wire: THREE.LineSegments | null = null;
  private beam: THREE.Mesh | null = null;
  private sparks: THREE.Points | null = null;
  private readonly total: number;
  private readonly quick: boolean;

  /**
   * @param building solid building (local coords already in world space, e.g. a kit merge of one)
   * @param from     reveal start height (0 for a new building; old roof for vote growth)
   */
  constructor(
    building: THREE.Object3D,
    private cx: number,
    private cz: number,
    private height: number,
    private floors: number,
    brand: string,
    quality: "low" | "medium" | "high",
    private from = 0,
    private mode: "build" | "grow" = "build",
  ) {
    this.quick = quality === "low" || mode === "grow";
    this.total = this.quick ? (mode === "grow" ? 1.1 : 0.8) : 3.5;
    this.group.name = "construction";
    this.owned = withClip(building, this.plane);
    this.plane.constant = from;
    this.group.add(building);

    // glowing lot outline (frame of 4 thin bars)
    const lotGeo = new THREE.BufferGeometry();
    this.geos.push(lotGeo);
    const bars: THREE.BufferGeometry[] = [];
    const s = H + 0.04;
    const w = 0.018;
    for (const [x0, z0, x1, z1] of [
      [-s, -s, s, -s + w],
      [-s, s - w, s, s],
      [-s, -s, -s + w, s],
      [s - w, -s, s, s],
    ]) {
      const b = new THREE.BoxGeometry(x1 - x0, 0.006, z1 - z0);
      b.translate((x0 + x1) / 2 + cx, 0.04, (z0 + z1) / 2 + cz);
      bars.push(b);
    }
    const lotMat = additive(brand, 0);
    this.owned.push(lotMat);
    this.lot = new THREE.Mesh(mergeSimple(bars), lotMat);
    this.geos.push(this.lot.geometry);
    this.group.add(this.lot);
    if (mode === "grow") this.lot.visible = false;

    if (!this.quick) {
      // holographic wireframe: block edges + a ring per floor
      const pts: number[] = [];
      const ring = (y: number) => {
        const c = [
          [-H, -H],
          [H, -H],
          [H, H],
          [-H, H],
        ];
        for (let i = 0; i < 4; i++) pts.push(cx + c[i][0], y, cz + c[i][1], cx + c[(i + 1) % 4][0], y, cz + c[(i + 1) % 4][1]);
      };
      const levels = [0, KIT.groundFloorHeight];
      for (let k = 1; k <= floors; k++) levels.push(KIT.groundFloorHeight + KIT.floorHeight * k);
      levels.forEach(ring);
      for (const [x, z] of [
        [-H, -H],
        [H, -H],
        [H, H],
        [-H, H],
      ])
        pts.push(cx + x, 0, cz + z, cx + x, height, cz + z);
      const wg = new THREE.BufferGeometry();
      wg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      this.geos.push(wg);
      const wm = new THREE.LineBasicMaterial({ color: "#7ef0e4", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
      wm.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), 0)];
      this.owned.push(wm);
      this.wire = new THREE.LineSegments(wg, wm);
      this.group.add(this.wire);

      // light beam (open cylinder, fades with height via vertex colours)
      const bg = new THREE.CylinderGeometry(H * 0.9, H * 1.05, 4, 24, 1, true);
      bg.translate(cx, 2, cz);
      const cols = new Float32Array(bg.getAttribute("position").count * 3);
      const pos = bg.getAttribute("position");
      const bc = new THREE.Color(brand).lerp(new THREE.Color("#ffffff"), 0.35);
      for (let i = 0; i < pos.count; i++) {
        const k = 1 - pos.getY(i) / 4;
        cols.set([bc.r * k, bc.g * k, bc.b * k], i * 3);
      }
      bg.setAttribute("color", new THREE.BufferAttribute(cols, 3));
      this.geos.push(bg);
      const bm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
      this.owned.push(bm);
      this.beam = new THREE.Mesh(bg, bm);
      this.group.add(this.beam);

      // rising sparks
      const n = quality === "high" ? 120 : 60;
      const sp = new Float32Array(n * 3);
      const seed = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = H * (0.6 + Math.random() * 0.6);
        sp.set([cx + Math.cos(a) * r, Math.random() * height, cz + Math.sin(a) * r], i * 3);
        seed[i] = Math.random();
      }
      const sg = new THREE.BufferGeometry();
      sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
      this.geos.push(sg);
      const smat = new THREE.PointsMaterial({ color: bc, size: 0.035, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
      this.owned.push(smat);
      this.sparks = new THREE.Points(sg, smat);
      this.group.add(this.sparks);
    }
  }

  skip() {
    this.t = this.total;
  }

  /** Advance; returns true when finished. */
  update(dt: number): boolean {
    this.t = Math.min(this.total, this.t + dt);
    const t = this.t;
    const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
    const lotMat = this.lot.material as THREE.MeshBasicMaterial;
    if (this.quick) {
      const k = ease(t / this.total);
      this.plane.constant = this.from + (this.height + 0.6 - this.from) * k;
      lotMat.opacity = this.mode === "build" ? 0.9 * (1 - k) : 0;
    } else {
      // 0–0.7 s lot pulse
      lotMat.opacity = t < 3.2 ? 0.55 + 0.45 * Math.sin(t * 9) : Math.max(0, 1 - (t - 3.2) / 0.3);
      // 0.4–1.9 s wireframe rises floor by floor
      const wire = this.wire!.material as THREE.LineBasicMaterial;
      const wk = Math.min(1, Math.max(0, (t - 0.4) / 1.5));
      const levels = this.floors + 2;
      const stepped = Math.ceil(wk * levels) / levels;
      wire.clippingPlanes![0].constant = stepped * (this.height + 0.02);
      wire.opacity = t < 3.0 ? Math.min(0.9, (t - 0.3) * 3) : Math.max(0, 0.9 - (t - 3.0) * 2);
      // 1.6–3.2 s solid materialises bottom-up
      const sk = ease((t - 1.6) / 1.6);
      this.plane.constant = this.from + (this.height + 0.6 - this.from) * sk;
      // beam + sparks during the reveal
      const bm = this.beam!.material as THREE.MeshBasicMaterial;
      bm.opacity = t < 1.4 ? 0 : t < 1.8 ? (t - 1.4) * 1.6 : Math.max(0, 0.65 - (t - 2.8) * 1.0);
      const smat = this.sparks!.material as THREE.PointsMaterial;
      smat.opacity = t < 1.6 ? 0 : Math.max(0, 1 - Math.abs(t - 2.5) * 1.1);
      const pos = this.sparks!.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) + dt * (0.35 + (i % 7) * 0.05);
        if (y > this.height + 0.4) y = 0;
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
    }
    if (this.t >= this.total) this.done = true;
    return this.done;
  }

  dispose() {
    this.owned.forEach((m) => m.dispose());
    this.geos.forEach((g) => g.dispose());
  }
}

/** Hover: lifted copy of the building + thick brand-colour rim (12 bars around its bounds). */
export function hoverRig(building: THREE.Object3D, brand: string): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  group.name = "hover";
  const box = new THREE.Box3().setFromObject(building);
  building.position.y += 0.04;
  // emissive boost on the copy
  const owned: THREE.Material[] = [];
  const glow = new THREE.Color(brand).multiplyScalar(0.22);
  building.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const boost = (x: THREE.Material) => {
      const c = x.clone();
      const s = c as THREE.MeshStandardMaterial;
      if (s.emissive) s.emissive.add(glow);
      owned.push(c);
      return c;
    };
    m.material = Array.isArray(m.material) ? m.material.map(boost) : boost(m.material);
  });
  group.add(building);
  // rim bars
  const min = box.min.clone().addScalar(-0.012);
  const max = box.max.clone().addScalar(0.012);
  max.y += 0.04;
  min.y += 0.04;
  const t = 0.014;
  const bars: THREE.BufferGeometry[] = [];
  const bar = (a: THREE.Vector3, b: THREE.Vector3) => {
    const g = new THREE.BoxGeometry(Math.abs(b.x - a.x) + t, Math.abs(b.y - a.y) + t, Math.abs(b.z - a.z) + t);
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    bars.push(g);
  };
  const xs = [min.x, max.x];
  const ys = [min.y, max.y];
  const zs = [min.z, max.z];
  for (const y of ys) for (const z of zs) bar(new THREE.Vector3(min.x, y, z), new THREE.Vector3(max.x, y, z));
  for (const y of ys) for (const x of xs) bar(new THREE.Vector3(x, y, min.z), new THREE.Vector3(x, y, max.z));
  for (const x of xs) for (const z of zs) bar(new THREE.Vector3(x, min.y, z), new THREE.Vector3(x, max.y, z));
  const rimGeo = mergeSimple(bars);
  const rimMat = additive(new THREE.Color(brand).lerp(new THREE.Color("#ffffff"), 0.25), 0.9);
  owned.push(rimMat);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  rim.renderOrder = 4;
  group.add(rim);
  return {
    group,
    dispose: () => {
      owned.forEach((m) => m.dispose());
      rimGeo.dispose();
    },
  };
}

function mergeSimple(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  for (const g of geos) {
    const base = pos.length / 3;
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) pos.push(p.getX(i), p.getY(i), p.getZ(i));
    const I = g.index!;
    for (let i = 0; i < I.count; i++) idx.push(base + I.getX(i));
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(idx);
  out.computeVertexNormals();
  return out;
}

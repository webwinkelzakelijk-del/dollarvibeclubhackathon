import { SHOW_TRAFFIC } from "@/lib/flags";
import * as THREE from "three";
import type { Layout } from "./ground";
import { emitOf, KIND, Parts, type PBR } from "./parts";
import type { Kit } from "./kit";
import { KitInstances, kitClone } from "./kitprops";

/**
 * Lane K — city life, all driven by ONE onFrame(dt) call:
 *   flying pods on sky lanes at 3 altitudes (instanced) + additive light trails (instanced quads),
 *   delivery drones, the maglev train on its elevated loop, hover-boats on the water.
 * Densities: low = nothing (no animation at all), medium ≈ 1/3, high = full.
 */
export type Quality = "low" | "medium" | "high";
const SATIN: PBR = [0.35, 0.4];
const ALT = [1.25, 1.7, 2.2];

type Mover = { lane: number; alt: number; speed: number; t: number; dir: 1 | -1; v?: number; slot?: number };

export class CityLife {
  readonly group = new THREE.Group();
  private pods: THREE.InstancedMesh | null = null;
  private trails: THREE.InstancedMesh | null = null;
  private drones: THREE.InstancedMesh | null = null;
  private boats: THREE.InstancedMesh | null = null;
  private train: THREE.Group | null = null;
  private podMovers: Mover[] = [];
  private droneMovers: Mover[] = [];
  private boatMovers: Mover[] = [];
  private trainT = 0;
  private kitFlyers: KitInstances[] = [];
  private kitDrones: KitInstances | null = null;
  private kitBoats: KitInstances | null = null;
  private cars: KitInstances[] = [];
  private podScale = 0.6;
  private carMovers: Mover[] = [];
  private kitOwned: KitInstances[] = [];
  private loopLens: number[] = [];
  private loopTotal = 0;
  private trailTex: THREE.Texture | null = null;
  private trailMat: THREE.MeshBasicMaterial | null = null;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3(1, 1, 1);

  constructor(
    private L: Layout,
    private cityMat: THREE.Material,
    quality: Quality,
    brandColours: string[],
    kit: Kit | null = null,
  ) {
    this.group.name = "city-life";
    const k = quality === "low" ? 0 : quality === "high" ? 1 : 0.34;
    if (k === 0 || L.lanes.length === 0) return;
    const nPods = Math.max(4, Math.round(Math.min(L.lanes.length * 3, 72) * k));
    const nDrones = SHOW_TRAFFIC ? Math.round(12 * k) : 0;
    const nBoats = Math.max(2, Math.round(6 * k));
    const rnd = mulberry(7);

    // pods: white capsule body, emissive head (white) + tail (brand) lights
    if (SHOW_TRAFFIC) {
    const podG = new Parts()
      .box(-0.07, -0.018, -0.028, 0.07, 0.018, 0.028, "#f1f4f7", SATIN)
      .box(-0.03, 0.01, -0.022, 0.035, 0.032, 0.022, "#1d3a52", [0.1, 0.8])
      .box(0.068, -0.01, -0.02, 0.078, 0.01, 0.02, "#ffffff", SATIN, emitOf("#ffffff", KIND.led, 2.2))
      .box(-0.078, -0.01, -0.02, -0.068, 0.01, 0.02, "#ff6b6b", SATIN, emitOf("#ff5a5a", KIND.led, 2))
      .build();
    this.pods = new THREE.InstancedMesh(podG, cityMat, nPods);
    this.pods.frustumCulled = false;
    // flyers: library craft/pods when loaded (future-looking), else the kit's prop__flyer_*
    // light-coloured craft only (dark ones read as bugs against the city)
    const lib = kit ? [...kit.variants("flyer__pod_white"), ...kit.variants("flyer__pod_silver"), ...kit.variants("prop__flyer")] : [];
    const variants = (lib.length ? lib : kit ? kit.variants("prop__flyer") : []).slice(0, quality === "high" ? 4 : 2);
    if (lib.length) this.podScale = 1; // library scale is final
    if (variants.length) {
      const per = variants.map((_, vi) => Math.ceil((nPods - vi) / variants.length));
      this.kitFlyers = variants.map((n, vi) => new KitInstances(kit!, n, per[vi], false));
      this.kitOwned.push(...this.kitFlyers);
    }
    // trails: additive gradient quads behind each pod
    this.trailTex = gradientTexture();
    this.trailMat = new THREE.MeshBasicMaterial({ map: this.trailTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const trailG = new THREE.PlaneGeometry(0.9, 0.05);
    trailG.rotateX(-Math.PI / 2);
    trailG.translate(-0.37, 0, 0);
    this.trails = new THREE.InstancedMesh(trailG, this.trailMat, nPods);
    this.trails.frustumCulled = false;
    const col = new THREE.Color();
    for (let i = 0; i < nPods; i++) {
      const nv = this.kitFlyers.length;
      this.podMovers.push({ lane: Math.floor(rnd() * L.lanes.length), alt: ALT[i % 3] + (rnd() - 0.5) * 0.12, speed: 0.55 + rnd() * 0.45, t: rnd(), dir: rnd() < 0.5 ? 1 : -1, v: nv ? i % nv : 0, slot: nv ? Math.floor(i / nv) : i });
      this.trails.setColorAt(i, col.set(brandColours[i % brandColours.length] ?? "#72c6bd"));
    }
    if (this.kitFlyers.length) {
      this.pods.geometry.dispose();
      this.pods = null;
      for (const f of this.kitFlyers) this.group.add(f.group);
      this.group.add(this.trails);
    } else this.group.add(this.pods, this.trails);
    }

    if (nDrones > 0) {
      const droneG = new Parts()
        .box(-0.025, -0.008, -0.025, 0.025, 0.008, 0.025, "#e8eef4", SATIN)
        .box(-0.05, 0.004, -0.004, 0.05, 0.008, 0.004, "#aeb7c1", SATIN)
        .box(-0.004, 0.004, -0.05, 0.004, 0.008, 0.05, "#aeb7c1", SATIN)
        .box(-0.006, -0.016, -0.006, 0.006, -0.008, 0.006, "#f2c06b", SATIN, emitOf("#f2c06b", KIND.led, 2.5))
        .build();
      this.drones = new THREE.InstancedMesh(droneG, cityMat, nDrones);
      this.drones.frustumCulled = false;
      if (kit?.part("prop__drone")) {
        this.kitDrones = new KitInstances(kit, "prop__drone", nDrones, false);
        this.kitOwned.push(this.kitDrones);
      }
      for (let i = 0; i < nDrones; i++) this.droneMovers.push({ lane: Math.floor(rnd() * L.lanes.length), alt: 0.7 + rnd() * 0.3, speed: 0.18 + rnd() * 0.12, t: rnd(), dir: rnd() < 0.5 ? 1 : -1 });
      if (this.kitDrones) {
        this.drones.geometry.dispose();
        this.drones = null;
        this.group.add(this.kitDrones.group);
      } else this.group.add(this.drones);
    }

    const boatG = new Parts()
      .box(-0.13, 0, -0.05, 0.13, 0.04, 0.05, "#f4f6f8", SATIN)
      .box(-0.05, 0.04, -0.035, 0.07, 0.075, 0.035, "#1d3a52", [0.1, 0.8])
      .box(-0.135, 0.005, -0.04, -0.125, 0.025, 0.04, "#72c6bd", SATIN, emitOf("#72c6bd", KIND.led, 2))
      .build();
    this.boats = new THREE.InstancedMesh(boatG, cityMat, nBoats);
    this.boats.frustumCulled = false;
    if (kit?.part("prop__hoverboat")) {
      this.kitBoats = new KitInstances(kit, "prop__hoverboat", nBoats, false);
      this.kitOwned.push(this.kitBoats);
    }
    for (let i = 0; i < nBoats; i++) this.boatMovers.push({ lane: i % L.channels.length, alt: 0, speed: 0.12 + rnd() * 0.06, t: rnd(), dir: 1 });
    if (this.kitBoats) {
      this.boats.geometry.dispose();
      this.boats = null;
      this.group.add(this.kitBoats.group);
    } else this.group.add(this.boats);

    // maglev train: 3 cars
    this.train = new THREE.Group();
    const carG = new Parts()
      .box(-0.14, 0, -0.045, 0.14, 0.07, 0.045, "#f5f7f9", SATIN)
      .box(-0.12, 0.03, 0.045, 0.12, 0.055, 0.047, "#1d3a52", [0.1, 0.8], emitOf("#cfe6ff", KIND.window, 1.2))
      .box(-0.12, 0.03, -0.047, 0.12, 0.055, -0.045, "#1d3a52", [0.1, 0.8], emitOf("#cfe6ff", KIND.window, 1.2))
      .box(-0.14, -0.006, -0.03, 0.14, 0, 0.03, "#72c6bd", SATIN, emitOf("#72c6bd", KIND.led, 2))
      .build();
    for (let i = 0; i < 3; i++) {
      const k = kit ? kitClone(kit, i === 0 ? "prop__maglev_head" : "prop__maglev_car", 0, 0, 0) : null;
      if (k) {
        k.traverse((o) => ((o as THREE.Mesh).castShadow = false));
        this.train.add(k);
        continue;
      }
      const car = new THREE.Mesh(carG, cityMat);
      car.castShadow = true;
      this.train.add(car);
    }
    const loop = [...L.loop, L.loop[0]];
    for (let i = 0; i < 4; i++) this.loopLens.push(loop[i].distanceTo(loop[i + 1]));
    this.loopTotal = this.loopLens.reduce((a, b) => a + b, 0);
    this.group.add(this.train);

    // ground cars (library vehicles): right-hand lanes along every street
    const carNames = kit ? kit.variants("car__").filter((n) => !/truck|delivery_flat/.test(n)).slice(0, quality === "high" ? 4 : 2) : [];
    if (SHOW_TRAFFIC && carNames.length && L.lanes.length) {
      const nCars = Math.round(Math.min(L.lanes.length * 2, 40) * k);
      const per = carNames.map((_, vi) => Math.ceil((nCars - vi) / carNames.length));
      this.cars = carNames.map((n, vi) => new KitInstances(kit!, n, per[vi], false));
      this.kitOwned.push(...this.cars);
      for (let i = 0; i < nCars; i++) this.carMovers.push({ lane: i % L.lanes.length, alt: 0.025, speed: 0.22 + rnd() * 0.12, t: rnd(), dir: i % 2 ? 1 : -1, v: i % carNames.length, slot: Math.floor(i / carNames.length) });
      for (const cr of this.cars) this.group.add(cr.group);
    }
    this.update(0);
  }

  get animated(): boolean {
    return !!this.pods || this.kitFlyers.length > 0 || this.cars.length > 0 || !!this.train || !!this.boats || !!this.kitBoats;
  }

  /** Advance everything by dt seconds. */
  update(dt: number) {
    const L = this.L;
    if ((this.pods || this.kitFlyers.length) && this.trails) {
      for (let i = 0; i < this.podMovers.length; i++) {
        const mv = this.podMovers[i];
        const lane = L.lanes[mv.lane];
        const len = lane.a.distanceTo(lane.b);
        mv.t = (mv.t + (dt * mv.speed) / len) % 1;
        const t = mv.dir === 1 ? mv.t : 1 - mv.t;
        this.v.lerpVectors(lane.a, lane.b, t);
        this.v.y = mv.alt;
        const along = lane.b.x !== lane.a.x ? "x" : "z";
        const yaw = along === "x" ? (mv.dir === 1 ? 0 : Math.PI) : mv.dir === 1 ? -Math.PI / 2 : Math.PI / 2;
        this.q.setFromAxisAngle(UP, yaw);
        // fade in/out at lane ends
        const edge = Math.min(t, 1 - t);
        this.s.setScalar(this.podScale * (edge < 0.04 ? edge / 0.04 : 1));
        this.m.compose(this.v, this.q, this.s);
        if (this.pods) this.pods.setMatrixAt(i, this.m);
        else this.kitFlyers[mv.v ?? 0]?.setMatrixAt(mv.slot ?? 0, this.m);
        this.trails.setMatrixAt(i, this.m);
      }
      if (this.pods) this.pods.instanceMatrix.needsUpdate = true;
      for (const f of this.kitFlyers) f.commit();
      this.trails.instanceMatrix.needsUpdate = true;
    }
    if (this.drones || this.kitDrones) {
      for (let i = 0; i < this.droneMovers.length; i++) {
        const mv = this.droneMovers[i];
        const lane = L.lanes[mv.lane];
        const len = lane.a.distanceTo(lane.b);
        mv.t = (mv.t + (dt * mv.speed) / len) % 1;
        const t = mv.dir === 1 ? mv.t : 1 - mv.t;
        this.v.lerpVectors(lane.a, lane.b, t);
        this.v.x += 0.15;
        this.v.z += 0.15;
        this.v.y = mv.alt + Math.sin((mv.t * len) / 0.3) * 0.02;
        this.s.setScalar(1);
        this.m.compose(this.v, this.q.identity(), this.s);
        if (this.drones) this.drones.setMatrixAt(i, this.m);
        else this.kitDrones!.setMatrixAt(i, this.m);
      }
      if (this.drones) this.drones.instanceMatrix.needsUpdate = true;
      this.kitDrones?.commit();
    }
    if (this.boats || this.kitBoats) {
      for (let i = 0; i < this.boatMovers.length; i++) {
        const mv = this.boatMovers[i];
        const ch = L.channels[mv.lane];
        const len = ch.a.distanceTo(ch.b);
        mv.t = (mv.t + (dt * mv.speed) / len) % 1;
        this.v.lerpVectors(ch.a, ch.b, mv.t);
        this.v.y = -0.16 + 0.03;
        const dx = ch.b.x - ch.a.x;
        const dz = ch.b.z - ch.a.z;
        this.q.setFromAxisAngle(UP, Math.atan2(-dz, dx));
        const edge = Math.min(mv.t, 1 - mv.t);
        this.s.setScalar(edge < 0.05 ? edge / 0.05 : 1);
        this.m.compose(this.v, this.q, this.s);
        if (this.boats) this.boats.setMatrixAt(i, this.m);
        else this.kitBoats!.setMatrixAt(i, this.m);
      }
      if (this.boats) this.boats.instanceMatrix.needsUpdate = true;
      this.kitBoats?.commit();
    }
    if (this.cars.length) {
      for (const mv of this.carMovers) {
        const lane = L.lanes[mv.lane];
        const len = lane.a.distanceTo(lane.b);
        mv.t = (mv.t + (dt * mv.speed) / len) % 1;
        const t = mv.dir === 1 ? mv.t : 1 - mv.t;
        this.v.lerpVectors(lane.a, lane.b, t);
        const alongX = lane.b.x !== lane.a.x;
        // drive on the right: offset perpendicular to the direction of travel
        const off = 0.045 * mv.dir;
        if (alongX) this.v.z += off;
        else this.v.x -= off;
        this.v.y = mv.alt;
        const yaw = alongX ? (mv.dir === 1 ? 0 : Math.PI) : mv.dir === 1 ? -Math.PI / 2 : Math.PI / 2;
        this.q.setFromAxisAngle(UP, yaw);
        const edge = Math.min(t, 1 - t);
        this.s.setScalar(edge < 0.03 ? edge / 0.03 : 1);
        this.m.compose(this.v, this.q, this.s);
        this.cars[mv.v ?? 0]?.setMatrixAt(mv.slot ?? 0, this.m);
      }
      for (const cr of this.cars) cr.commit();
    }
    if (this.train) {
      this.trainT = (this.trainT + dt * 0.55) % this.loopTotal;
      this.train.children.forEach((car, i) => {
        let d = (this.trainT - i * 0.3 + this.loopTotal) % this.loopTotal;
        const loop = [...L.loop, L.loop[0]];
        let seg = 0;
        while (d > this.loopLens[seg]) d -= this.loopLens[seg++];
        const a = loop[seg];
        const b = loop[seg + 1];
        car.position.lerpVectors(a, b, d / this.loopLens[seg]);
        car.position.y = a.y + 0.004;
        car.rotation.y = Math.atan2(-(b.z - a.z), b.x - a.x);
      });
    }
  }

  dispose() {
    this.kitOwned.forEach((k) => k.dispose());
    this.group.traverse((o) => {
      if ((o as THREE.InstancedMesh).isInstancedMesh || !(o as THREE.Mesh).isMesh) return;
      if (!o.userData.kitShared) (o as THREE.Mesh).geometry?.dispose();
    });
    this.trailMat?.dispose();
    this.trailTex?.dispose();
  }
}

const UP = new THREE.Vector3(0, 1, 0);

function gradientTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 8;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 128, 0);
  grad.addColorStop(0, "rgba(255,255,255,0)");
  grad.addColorStop(1, "rgba(255,255,255,0.9)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 8);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function mulberry(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

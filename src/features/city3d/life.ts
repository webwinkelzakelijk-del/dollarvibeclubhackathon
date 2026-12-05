import * as THREE from "three";
import type { Layout } from "./ground";
import { emitOf, KIND, Parts, type PBR } from "./parts";

/**
 * Lane K — city life, all driven by ONE onFrame(dt) call:
 *   flying pods on sky lanes at 3 altitudes (instanced) + additive light trails (instanced quads),
 *   delivery drones, the maglev train on its elevated loop, hover-boats on the water.
 * Densities: low = nothing (no animation at all), medium ≈ 1/3, high = full.
 */
export type Quality = "low" | "medium" | "high";
const SATIN: PBR = [0.35, 0.4];
const ALT = [1.25, 1.7, 2.2];

type Mover = { lane: number; alt: number; speed: number; t: number; dir: 1 | -1 };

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
  ) {
    this.group.name = "city-life";
    const k = quality === "low" ? 0 : quality === "high" ? 1 : 0.34;
    if (k === 0 || L.lanes.length === 0) return;
    const nPods = Math.max(4, Math.round(Math.min(L.lanes.length * 3, 72) * k));
    const nDrones = Math.round(12 * k);
    const nBoats = Math.max(2, Math.round(6 * k));
    const rnd = mulberry(7);

    // pods: white capsule body, emissive head (white) + tail (brand) lights
    const podG = new Parts()
      .box(-0.07, -0.018, -0.028, 0.07, 0.018, 0.028, "#f1f4f7", SATIN)
      .box(-0.03, 0.01, -0.022, 0.035, 0.032, 0.022, "#1d3a52", [0.1, 0.8])
      .box(0.068, -0.01, -0.02, 0.078, 0.01, 0.02, "#ffffff", SATIN, emitOf("#ffffff", KIND.led, 2.2))
      .box(-0.078, -0.01, -0.02, -0.068, 0.01, 0.02, "#ff6b6b", SATIN, emitOf("#ff5a5a", KIND.led, 2))
      .build();
    this.pods = new THREE.InstancedMesh(podG, cityMat, nPods);
    this.pods.frustumCulled = false;
    // trails: additive gradient quads behind each pod
    this.trailTex = gradientTexture();
    this.trailMat = new THREE.MeshBasicMaterial({ map: this.trailTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const trailG = new THREE.PlaneGeometry(0.7, 0.03);
    trailG.rotateX(-Math.PI / 2);
    trailG.translate(-0.37, 0, 0);
    this.trails = new THREE.InstancedMesh(trailG, this.trailMat, nPods);
    this.trails.frustumCulled = false;
    const col = new THREE.Color();
    for (let i = 0; i < nPods; i++) {
      this.podMovers.push({ lane: Math.floor(rnd() * L.lanes.length), alt: ALT[i % 3] + (rnd() - 0.5) * 0.12, speed: 0.55 + rnd() * 0.45, t: rnd(), dir: rnd() < 0.5 ? 1 : -1 });
      this.trails.setColorAt(i, col.set(brandColours[i % brandColours.length] ?? "#72c6bd"));
    }
    this.group.add(this.pods, this.trails);

    if (nDrones > 0) {
      const droneG = new Parts()
        .box(-0.025, -0.008, -0.025, 0.025, 0.008, 0.025, "#e8eef4", SATIN)
        .box(-0.05, 0.004, -0.004, 0.05, 0.008, 0.004, "#aeb7c1", SATIN)
        .box(-0.004, 0.004, -0.05, 0.004, 0.008, 0.05, "#aeb7c1", SATIN)
        .box(-0.006, -0.016, -0.006, 0.006, -0.008, 0.006, "#f2c06b", SATIN, emitOf("#f2c06b", KIND.led, 2.5))
        .build();
      this.drones = new THREE.InstancedMesh(droneG, cityMat, nDrones);
      this.drones.frustumCulled = false;
      for (let i = 0; i < nDrones; i++) this.droneMovers.push({ lane: Math.floor(rnd() * L.lanes.length), alt: 0.7 + rnd() * 0.3, speed: 0.18 + rnd() * 0.12, t: rnd(), dir: rnd() < 0.5 ? 1 : -1 });
      this.group.add(this.drones);
    }

    const boatG = new Parts()
      .box(-0.13, 0, -0.05, 0.13, 0.04, 0.05, "#f4f6f8", SATIN)
      .box(-0.05, 0.04, -0.035, 0.07, 0.075, 0.035, "#1d3a52", [0.1, 0.8])
      .box(-0.135, 0.005, -0.04, -0.125, 0.025, 0.04, "#72c6bd", SATIN, emitOf("#72c6bd", KIND.led, 2))
      .build();
    this.boats = new THREE.InstancedMesh(boatG, cityMat, nBoats);
    this.boats.frustumCulled = false;
    for (let i = 0; i < nBoats; i++) this.boatMovers.push({ lane: i % L.channels.length, alt: 0, speed: 0.12 + rnd() * 0.06, t: rnd(), dir: 1 });
    this.group.add(this.boats);

    // maglev train: 3 cars
    this.train = new THREE.Group();
    const carG = new Parts()
      .box(-0.14, 0, -0.045, 0.14, 0.07, 0.045, "#f5f7f9", SATIN)
      .box(-0.12, 0.03, 0.045, 0.12, 0.055, 0.047, "#1d3a52", [0.1, 0.8], emitOf("#cfe6ff", KIND.window, 1.2))
      .box(-0.12, 0.03, -0.047, 0.12, 0.055, -0.045, "#1d3a52", [0.1, 0.8], emitOf("#cfe6ff", KIND.window, 1.2))
      .box(-0.14, -0.006, -0.03, 0.14, 0, 0.03, "#72c6bd", SATIN, emitOf("#72c6bd", KIND.led, 2))
      .build();
    for (let i = 0; i < 3; i++) {
      const car = new THREE.Mesh(carG, cityMat);
      car.castShadow = true;
      this.train.add(car);
    }
    const loop = [...L.loop, L.loop[0]];
    for (let i = 0; i < 4; i++) this.loopLens.push(loop[i].distanceTo(loop[i + 1]));
    this.loopTotal = this.loopLens.reduce((a, b) => a + b, 0);
    this.group.add(this.train);
    this.update(0);
  }

  get animated(): boolean {
    return !!this.pods;
  }

  /** Advance everything by dt seconds. */
  update(dt: number) {
    const L = this.L;
    if (this.pods && this.trails) {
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
        this.s.setScalar(0.6 * (edge < 0.04 ? edge / 0.04 : 1));
        this.m.compose(this.v, this.q, this.s);
        this.pods.setMatrixAt(i, this.m);
        this.trails.setMatrixAt(i, this.m);
      }
      this.pods.instanceMatrix.needsUpdate = true;
      this.trails.instanceMatrix.needsUpdate = true;
    }
    if (this.drones) {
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
        this.drones.setMatrixAt(i, this.m);
      }
      this.drones.instanceMatrix.needsUpdate = true;
    }
    if (this.boats) {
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
        this.boats.setMatrixAt(i, this.m);
      }
      this.boats.instanceMatrix.needsUpdate = true;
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
    this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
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

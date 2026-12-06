/**
 * R-1 — stylised figures (capsule body + head + a teal visor band; NO photoreal people): ONE InstancedMesh with
 * instance colours and ONE inverted-hull cream outline that shares its instance matrices (2 draw calls for every
 * avatar in the space). Index 0 is the visitor; remote avatars (R-3's setAvatars) are eased towards their latest
 * synced position. Zero per-frame allocations.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { PAL, makeFigure, makeFigureOutline, type SpaceUniforms } from "./materials";
import type { SpaceAvatar } from "./types";

export const MAX_AVATARS = 48;
export const HEAD_Y = 2.12;

export type Av = {
  id: string;
  name: string;
  initials: string;
  hex: string;
  color: THREE.Color;
  x: number;
  z: number;
  /** eased remote target */
  tx: number;
  tz: number;
  heading: number;
  th: number;
  seat: string | null;
  seatY: number;
  sit: number;
  speaking: boolean;
  role: string;
  /** walk phase (bob) and speed (0..1) */
  phase: number;
  speed: number;
  self: boolean;
  alive: boolean;
};

function figureGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const tag = (g: THREE.BufferGeometry, r: number, gch: number) => {
    const ng = g.index ? g.toNonIndexed() : g;
    ng.deleteAttribute("uv");
    const n = ng.attributes.position.count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      c[i * 3] = r;
      c[i * 3 + 1] = gch;
    }
    ng.setAttribute("color", new THREE.BufferAttribute(c, 3));
    parts.push(ng);
  };
  const body = new THREE.CapsuleGeometry(0.3, 0.62, 4, 12);
  body.translate(0, 0.61, 0);
  tag(body, 1, 0);
  const head = new THREE.IcosahedronGeometry(0.27, 2);
  head.translate(0, 1.56, 0);
  tag(head, 0, 0);
  const visor = new THREE.CapsuleGeometry(0.075, 0.26, 2, 8);
  visor.rotateZ(Math.PI / 2);
  visor.translate(0, 1.6, 0.21);
  tag(visor, 0, 1);
  const g = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

/** any colour, toned into the night palette (Kevin: no extra hues at full strength) */
export function toneColor(hex: string | undefined, out: THREE.Color): THREE.Color {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return out.copy(PAL.active).lerp(PAL.canvas, 0.25);
  return out.set(hex).lerp(PAL.shadows, 0.25).lerp(PAL.canvas, 0.12);
}

export const initialsOf = (name: string) =>
  (name || "?")
    .split(/[\s._-]+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "?";

export class Avatars {
  readonly body: THREE.InstancedMesh;
  readonly outline: THREE.InstancedMesh;
  readonly list: Av[] = [];
  private geo: THREE.BufferGeometry;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(u: SpaceUniforms) {
    this.geo = figureGeometry();
    this.body = new THREE.InstancedMesh(this.geo, makeFigure(u), MAX_AVATARS);
    this.outline = new THREE.InstancedMesh(this.geo, makeFigureOutline(), MAX_AVATARS);
    this.outline.instanceMatrix = this.body.instanceMatrix;
    this.body.count = this.outline.count = 0;
    this.body.frustumCulled = this.outline.frustumCulled = false;
    // never a camera obstacle for the map's soft collision
    this.body.userData.collide = this.outline.userData.collide = false;
    this.body.name = "holo-space:avatars";
    this.body.renderOrder = 4;
    this.outline.renderOrder = 4;
    for (let i = 0; i < MAX_AVATARS; i++) this.body.setColorAt(i, PAL.active);
  }

  make(id: string, self: boolean): Av {
    return { id, name: "", initials: "?", hex: "", color: new THREE.Color(), x: 0, z: 0, tx: 0, tz: 0, heading: 0, th: 0, seat: null, seatY: 0.5, sit: 0, speaking: false, role: "guest", phase: 0, speed: 0, self, alive: true };
  }

  /** remote avatars from R-3 (the visitor stays at index 0) */
  sync(list: SpaceAvatar[], seatY: (seat: string) => number | null) {
    const self = this.list[0];
    const keep = new Map<string, Av>();
    for (let i = 1; i < this.list.length; i++) keep.set(this.list[i].id, this.list[i]);
    this.list.length = self ? 1 : 0;
    for (const a of list) {
      if (self && a.id === self.id) continue;
      if (this.list.length >= MAX_AVATARS) break;
      let av = keep.get(a.id);
      if (!av) {
        av = this.make(a.id, false);
        av.x = av.tx = a.x;
        av.z = av.tz = a.z;
        av.heading = av.th = a.heading ?? 0;
      }
      av.tx = a.x;
      av.tz = a.z;
      if (a.heading != null) av.th = a.heading;
      this.applyLook(av, a.name, a.color, a.initials);
      av.seat = a.seat ?? null;
      av.seatY = av.seat ? (seatY(av.seat) ?? 0.5) : 0.5;
      av.speaking = !!a.speaking;
      av.role = a.role ?? "guest";
      this.list.push(av);
    }
  }

  private byId = new Map<string, Av>();
  /**
   * R-3's eased poses (`remotes` from @/features/live, mutated in place) -> the avatar list, every frame, no
   * allocations except for newcomers. anim "sit:<seatId>" sits, "walk" bobs.
   */
  syncRemotes(
    remotes: Map<string, { pid: string; x: number; z: number; r: number; anim: string }>,
    info: (pid: string) => { name: string; avatar?: { color?: string; initials?: string }; host?: boolean; media?: { mic?: boolean } } | undefined,
    seatY: (seat: string) => number | null,
  ) {
    const self = this.list[0];
    this.list.length = self ? 1 : 0;
    for (const r of remotes.values()) {
      if (self && r.pid === self.id) continue;
      if (this.list.length >= MAX_AVATARS) break;
      let av = this.byId.get(r.pid);
      if (!av) {
        av = this.make(r.pid, false);
        av.x = av.tx = r.x;
        av.z = av.tz = r.z;
        av.heading = av.th = r.r;
        this.byId.set(r.pid, av);
      }
      av.tx = r.x;
      av.tz = r.z;
      av.th = r.r;
      const p = info(r.pid);
      if (p && (p.name !== av.name || (p.avatar?.color ?? "") !== av.hex)) this.applyLook(av, p.name, p.avatar?.color, p.avatar?.initials);
      av.role = p?.host ? "host" : "guest";
      av.speaking = !!p?.media?.mic;
      const sit = r.anim.startsWith("sit:") ? r.anim.slice(4) : null;
      if (sit !== av.seat) {
        av.seat = sit;
        av.seatY = sit ? (seatY(sit) ?? 0.5) : 0.5;
      }
      this.list.push(av);
    }
  }

  applyLook(av: Av, name: string, hex?: string, initials?: string) {
    av.name = name || "Guest";
    av.initials = (initials || initialsOf(av.name)).slice(0, 2).toUpperCase();
    const h = hex ?? "";
    if (h !== av.hex || !av.hex) {
      av.hex = h;
      toneColor(h || undefined, av.color);
    }
  }

  /** 0..1: shrinks the local avatar away (screen close-ups: it would stand between the camera and the board) */
  selfHide = 0;

  /** ease remotes, bob walkers, write the instance matrices */
  update(dt: number, t: number) {
    const n = this.list.length;
    for (let i = 0; i < n; i++) {
      const a = this.list[i];
      if (!a.self) {
        const k = 1 - Math.exp(-8 * dt);
        const dx = a.tx - a.x;
        const dz = a.tz - a.z;
        const d = Math.hypot(dx, dz);
        a.x += dx * k;
        a.z += dz * k;
        a.speed = Math.min(1, (d * k) / Math.max(1e-4, dt) / 3);
        if (d > 0.05 && !a.seat) a.th = Math.atan2(dx, dz);
      }
      let dh = (a.th - a.heading) % (Math.PI * 2);
      if (dh > Math.PI) dh -= Math.PI * 2;
      if (dh < -Math.PI) dh += Math.PI * 2;
      a.heading += dh * (1 - Math.exp(-12 * dt));
      a.sit += ((a.seat ? 1 : 0) - a.sit) * (1 - Math.exp(-10 * dt));
      a.phase += dt * 9 * a.speed;
      const bob = Math.abs(Math.sin(a.phase)) * 0.07 * a.speed;
      const breathe = 1 + Math.sin(t * 2.1 + i) * 0.012;
      this.p.set(a.x, bob + (a.seatY - 0.38) * a.sit, a.z);
      this.e.set(0.08 * a.speed, a.heading, Math.sin(a.phase) * 0.04 * a.speed);
      this.q.setFromEuler(this.e);
      const vis = a.self ? Math.max(0.0001, 1 - this.selfHide) : 1;
      this.s.set(vis, breathe * (1 - 0.2 * a.sit) * vis, vis);
      this.m.compose(this.p, this.q, this.s);
      this.body.setMatrixAt(i, this.m);
      this.body.setColorAt(i, a.color);
    }
    this.body.count = this.outline.count = n;
    this.body.instanceMatrix.needsUpdate = true;
    if (this.body.instanceColor) this.body.instanceColor.needsUpdate = true;
  }

  moving(): boolean {
    for (const a of this.list) if (a.speed > 0.01 || Math.abs(a.tx - a.x) + Math.abs(a.tz - a.z) > 0.01 || Math.abs(a.sit - (a.seat ? 1 : 0)) > 0.01) return true;
    return false;
  }

  dispose() {
    this.geo.dispose();
    (this.body.material as THREE.Material).dispose();
    (this.outline.material as THREE.Material).dispose();
    this.body.dispose();
  }
}

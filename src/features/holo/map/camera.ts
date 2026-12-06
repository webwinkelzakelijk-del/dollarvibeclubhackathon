/**
 * H-2 — camera controller (outside React, zero per-frame allocations).
 * State: ground target (x, z), distance, heading. Tilt follows distance: top-down when far,
 * ~52 deg (3/4 view) when close, smooth in log-distance. A flight / host can override the tilt.
 *
 * Input: wheel zooms toward the cursor (eased goal), drag pans with inertia (velocity from the last
 * 90 ms of samples), pinch zooms + pans around the midpoint, keyboard (arrows / WASD / + - / Q E).
 * Never touches `click` or `pointermove` propagation (the host picks).
 */
import * as THREE from "three";
import gsap from "gsap";
import { MAP_HALF } from "./district";

export const DEFAULT_DIST = 2000;
/** nearest the USER can zoom (wheel / pinch / keys); authored flights (room view) may go to FLY_MIN */
export const MIN_DIST = 190;
export const FLY_MIN = 50;
export const MAX_DIST = 6400; // C-2: far enough to see the whole floating slab
const PHI_CLOSE = THREE.MathUtils.degToRad(54);
/** C-2: far zoom keeps a 3/4 view of the slab (was top-down) */
const PHI_FAR = THREE.MathUtils.degToRad(34);
const NEAR_TILT = Math.log(260);
const FAR_TILT = Math.log(1500);
const BOUND = MAP_HALF * 0.78;
export const FOV = 34;

export type CamState = { x: number; z: number; dist: number; heading: number };

const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class HoloCamera {
  readonly cam: THREE.PerspectiveCamera;
  /** current (drawn) state */
  readonly cur: CamState = { x: 0, z: 0, dist: DEFAULT_DIST, heading: 0 };
  /** goal the current state eases toward */
  readonly goal: CamState = { x: 0, z: 0, dist: DEFAULT_DIST, heading: 0 };
  /** 0..1 weight of tiltOverride (polar, radians) */
  tiltW = 0;
  tiltOverride = 0;
  vx = 0;
  vz = 0;
  flying = false;
  locked = false;
  /** C-2 hover parallax: pointer target (-1..1, set by the engine), eased offset, enabled flag */
  readonly par = { tx: 0, ty: 0, x: 0, y: 0, on: false };
  private readonly parState: CamState = { x: 0, z: 0, dist: 0, heading: 0 };
  private flight: gsap.core.Tween | null = null;
  private w = 1;
  private h = 1;
  // scratch
  private readonly ray = new THREE.Ray();
  private readonly v3 = new THREE.Vector3();
  private readonly v3b = new THREE.Vector3();
  private readonly scratch: CamState = { x: 0, z: 0, dist: 0, heading: 0 };
  private readonly scratchCam = new THREE.PerspectiveCamera(FOV, 1, 1, 30000);
  readonly target = new THREE.Vector3();

  constructor() {
    this.cam = new THREE.PerspectiveCamera(FOV, 1, 1, 30000);
    this.apply(this.cam, this.cur);
  }

  setSize(w: number, h: number) {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    this.cam.aspect = this.scratchCam.aspect = this.w / this.h;
    this.cam.updateProjectionMatrix();
    this.scratchCam.updateProjectionMatrix();
  }

  /** polar angle from vertical for a distance (auto tilt), radians */
  autoPolar(dist: number) {
    return PHI_CLOSE - (PHI_CLOSE - PHI_FAR) * sstep(NEAR_TILT, FAR_TILT, Math.log(dist));
  }
  polar(s: CamState) {
    const a = this.autoPolar(s.dist);
    return a + (this.tiltOverride - a) * this.tiltW;
  }
  tilt01() {
    return this.polar(this.cur) / PHI_CLOSE;
  }

  private pitchOff = 0;
  /** pose a camera for a state */
  apply(cam: THREE.PerspectiveCamera, s: CamState) {
    const phi = Math.max(0, this.polar(s) + this.pitchOff);
    const hd = THREE.MathUtils.degToRad(s.heading);
    const sp = Math.sin(phi);
    // heading 0: camera south of target looking north (-Z); screen-up = north
    cam.position.set(s.x + Math.sin(hd) * sp * s.dist, Math.cos(phi) * s.dist, s.z + Math.cos(hd) * sp * s.dist);
    cam.up.set(-Math.sin(hd), 0, -Math.cos(hd));
    this.v3.set(s.x, 0, s.z);
    cam.lookAt(this.v3);
    cam.near = Math.max(1, s.dist * 0.05);
    cam.far = s.dist * 6 + 4000;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  /** ground point (y=0) under css px (sx, sy) for a state; returns false if the ray misses */
  groundAt(sx: number, sy: number, s: CamState, out: THREE.Vector3): boolean {
    const cam = this.scratchCam;
    this.apply(cam, s);
    this.v3b.set((sx / this.w) * 2 - 1, -(sy / this.h) * 2 + 1, 0.5).unproject(cam);
    this.ray.origin.copy(cam.position);
    this.ray.direction.copy(this.v3b).sub(cam.position).normalize();
    const dy = this.ray.direction.y;
    if (dy > -1e-4) return false;
    const t = -this.ray.origin.y / dy;
    out.copy(this.ray.direction).multiplyScalar(t).add(this.ray.origin);
    return true;
  }

  /**
   * Soft collision: returns true when the eye for `s` would be inside (or within a margin of) an obstacle.
   * Set by the engine from the lane layers (block instances).
   */
  blocked: ((ex: number, ey: number, ez: number) => boolean) | null = null;
  /** minimum distance when focusing (x, z): set by the engine from the building under the focus */
  minDistAt: ((x: number, z: number) => number) | null = null;
  private readonly eye = new THREE.Vector3();
  eyeOf(s: CamState, out: THREE.Vector3) {
    const phi = this.polar(s);
    const hd = THREE.MathUtils.degToRad(s.heading);
    const sp = Math.sin(phi);
    return out.set(s.x + Math.sin(hd) * sp * s.dist, Math.cos(phi) * s.dist, s.z + Math.cos(hd) * sp * s.dist);
  }
  /** push `s` outwards (larger distance) until the eye is clear of obstacles; true if it moved */
  resolveCollision(s: CamState): boolean {
    if (!this.blocked) return false;
    let moved = false;
    for (let i = 0; i < 40; i++) {
      this.eyeOf(s, this.eye);
      if (!this.blocked(this.eye.x, this.eye.y, this.eye.z)) break;
      s.dist = Math.min(MAX_DIST, s.dist * 1.05);
      moved = true;
    }
    return moved;
  }

  clampState(s: CamState, minDist = MIN_DIST) {
    s.dist = Math.min(MAX_DIST, Math.max(minDist, s.dist));
    s.x = Math.min(BOUND, Math.max(-BOUND, s.x));
    s.z = Math.min(BOUND, Math.max(-BOUND, s.z));
  }

  private readonly pA = new THREE.Vector3();
  private readonly pB = new THREE.Vector3();
  /** zoom the goal by factor (<1 = in) keeping the ground point under (sx, sy) fixed */
  zoomAt(sx: number, sy: number, factor: number, direct = false) {
    this.cancelFlight();
    this.releaseTilt();
    const g = this.goal;
    const ok = this.groundAt(sx, sy, g, this.pA);
    g.dist = Math.min(MAX_DIST, Math.max(MIN_DIST, g.dist * factor));
    if (ok && this.groundAt(sx, sy, g, this.pB)) {
      g.x += this.pA.x - this.pB.x;
      g.z += this.pA.z - this.pB.z;
    }
    this.clampState(g);
    if (direct) Object.assign(this.cur, g);
  }

  // ---------- drag with inertia ----------
  private readonly anchor = new THREE.Vector3();
  private dragging = false;
  private readonly st = new Float64Array(16);
  private readonly sx = new Float64Array(16);
  private readonly sz = new Float64Array(16);
  private sn = 0;
  dragStart(px: number, py: number, t: number) {
    this.cancelFlight();
    this.vx = this.vz = 0;
    this.goal.dist = this.cur.dist; // stop zoom drift while grabbing
    this.dragging = this.groundAt(px, py, this.cur, this.anchor);
    this.sn = 0;
    this.sample(t);
  }
  dragMove(px: number, py: number, t: number) {
    if (!this.dragging) return;
    if (!this.groundAt(px, py, this.cur, this.pA)) return;
    this.cur.x += this.anchor.x - this.pA.x;
    this.cur.z += this.anchor.z - this.pA.z;
    this.clampState(this.cur);
    this.goal.x = this.cur.x;
    this.goal.z = this.cur.z;
    this.sample(t);
  }
  dragEnd(t: number) {
    if (!this.dragging) return;
    this.dragging = false;
    // velocity from samples within the last 90 ms
    const n = Math.min(this.sn, 16);
    const last = (this.sn - 1) & 15;
    let first = last;
    for (let i = 1; i < n; i++) {
      const k = (this.sn - 1 - i) & 15;
      if (t - this.st[k] > 90) break;
      first = k;
    }
    const dt = (this.st[last] - this.st[first]) / 1000;
    if (dt > 0.008 && t - this.st[last] < 60) {
      this.vx = (this.sx[last] - this.sx[first]) / dt;
      this.vz = (this.sz[last] - this.sz[first]) / dt;
      const max = this.cur.dist * 3;
      const sp = Math.hypot(this.vx, this.vz);
      if (sp > max) {
        this.vx *= max / sp;
        this.vz *= max / sp;
      }
    }
  }
  get isDragging() {
    return this.dragging;
  }
  private sample(t: number) {
    const k = this.sn & 15;
    this.st[k] = t;
    this.sx[k] = this.cur.x;
    this.sz[k] = this.cur.z;
    this.sn++;
  }

  panBy(dx: number, dz: number) {
    this.cancelFlight();
    this.goal.x += dx;
    this.goal.z += dz;
    this.clampState(this.goal);
  }

  releaseTilt() {
    if (this.tiltW > 0 && !this.flying) gsap.to(this, { tiltW: 0, duration: 0.8, ease: "power3.out", overwrite: "auto" });
  }

  cancelFlight() {
    if (this.flight) {
      this.flight.kill();
      this.flight = null;
      this.flying = false;
      Object.assign(this.goal, this.cur);
    }
  }

  /** expo-eased flight; tilt 0..1 (fraction of the max 3/4 tilt) overrides the auto tilt until the next user zoom */
  flyTo(x: number, z: number, dist: number | undefined, tilt: number | undefined, ms: number): Promise<void> {
    this.cancelFlight();
    this.vx = this.vz = 0;
    const from = { ...this.cur };
    const to: CamState = { x, z, dist: dist ?? this.cur.dist, heading: this.cur.heading };
    this.clampState(to, FLY_MIN);
    const tw0 = this.tiltW;
    const tw1 = tilt === undefined ? 0 : 1;
    if (tilt !== undefined) this.tiltOverride = Math.max(0, Math.min(1, tilt)) * PHI_CLOSE;
    // never end a flight inside (or nose-first against) a building: resolve the destination with its own tilt
    if (this.minDistAt) to.dist = Math.max(to.dist, this.minDistAt(to.x, to.z));
    this.tiltW = tw1;
    this.resolveCollision(to);
    this.tiltW = tw0;
    // arc: lift out a little on long hops so the flight reads
    const hop = Math.hypot(to.x - from.x, to.z - from.z);
    let lift = Math.min(1.6, 1 + hop / Math.max(from.dist, to.dist) * 0.35);
    const lf = Math.log(from.dist);
    const lt = Math.log(to.dist);
    // route: sample the eye along the path; raise the arc until it never passes through a building (or the hub glow)
    if (this.blocked && ms > 0) {
      const sm = this.scratch;
      for (let tries = 0; tries < 16; tries++) {
        let hit = false;
        for (let i = 1; i < 16 && !hit; i++) {
          const t = i / 16;
          const e = t < 0.5 ? 0.5 * Math.pow(2, 20 * t - 10) : 1 - 0.5 * Math.pow(2, -20 * t + 10); // expo.inOut
          sm.x = from.x + (to.x - from.x) * e;
          sm.z = from.z + (to.z - from.z) * e;
          sm.dist = Math.exp(lf + (lt - lf) * e) * (1 + (lift - 1) * Math.sin(Math.PI * e));
          sm.heading = from.heading;
          this.tiltW = tw0 + (tw1 - tw0) * e;
          this.eyeOf(sm, this.eye);
          hit = this.blocked(this.eye.x, this.eye.y, this.eye.z);
        }
        this.tiltW = tw0;
        if (!hit) break;
        lift += 0.25;
      }
    }
    const p = { t: 0 };
    if (ms <= 0) {
      Object.assign(this.cur, to);
      Object.assign(this.goal, to);
      this.tiltW = tw1;
      return Promise.resolve();
    }
    this.flying = true;
    return new Promise((resolve) => {
      this.flight = gsap.to(p, {
        t: 1,
        duration: ms / 1000,
        ease: "expo.inOut",
        onUpdate: () => {
          const t = p.t;
          this.cur.x = from.x + (to.x - from.x) * t;
          this.cur.z = from.z + (to.z - from.z) * t;
          this.cur.dist = Math.exp(lf + (lt - lf) * t) * (1 + (lift - 1) * Math.sin(Math.PI * t));
          this.tiltW = tw0 + (tw1 - tw0) * t;
          Object.assign(this.goal, this.cur);
        },
        onComplete: () => {
          this.flying = false;
          this.flight = null;
          Object.assign(this.cur, to);
          Object.assign(this.goal, to);
          resolve();
        },
        onInterrupt: () => resolve(),
      });
    });
  }

  /** advance easing + inertia; returns true while still moving */
  update(dt: number): boolean {
    let moving = this.flying || this.dragging;
    if (!this.flying && !this.dragging) {
      if (this.vx !== 0 || this.vz !== 0) {
        this.goal.x += this.vx * dt;
        this.goal.z += this.vz * dt;
        const decay = Math.exp(-4.2 * dt);
        this.vx *= decay;
        this.vz *= decay;
        if (Math.hypot(this.vx, this.vz) < this.cur.dist * 0.01) this.vx = this.vz = 0;
        this.clampState(this.goal);
        moving = true;
      }
      const k = 1 - Math.exp(-11 * dt);
      const c = this.cur;
      const g = this.goal;
      const ld = Math.log(c.dist);
      const lg = Math.log(g.dist);
      const ex = g.x - c.x;
      const ez = g.z - c.z;
      if (Math.abs(lg - ld) > 1e-4 || Math.abs(ex) + Math.abs(ez) > c.dist * 1e-4 || Math.abs(g.heading - c.heading) > 0.01) {
        c.dist = Math.exp(ld + (lg - ld) * k);
        c.x += ex * k;
        c.z += ez * k;
        c.heading += (g.heading - c.heading) * k;
        moving = true;
      } else {
        c.x = g.x;
        c.z = g.z;
        c.dist = g.dist;
        c.heading = g.heading;
      }
    }
    // soft collision for user-driven motion (authored flights / locked room view are exempt)
    if (!this.flying && !this.locked && moving && this.resolveCollision(this.cur)) {
      if (this.goal.dist < this.cur.dist) this.goal.dist = this.cur.dist;
    }
    // C-2 hover parallax: the camera floats around its target after the pointer (+-4 deg yaw, +-2.5 deg pitch,
    // a tiny lateral drift); full at home / far zoom, ~15 % up close, 0 while dragging / flying / in a room view
    const p = this.par;
    const amp = !p.on || this.dragging || this.flying || this.locked ? 0 : 0.15 + 0.85 * sstep(Math.log(450), Math.log(1100), Math.log(this.cur.dist));
    const kp = 1 - Math.exp(-(amp > 0 ? 3.2 : 6) * dt);
    const px = p.x + (p.tx * amp - p.x) * kp;
    const py = p.y + (p.ty * amp - p.y) * kp;
    const parMoving = Math.abs(px - p.x) + Math.abs(py - p.y) > 6e-4; // (sub-pixel drift does not keep the HUD waiting)
    p.x = Math.abs(px) < 1e-4 && amp === 0 ? 0 : px;
    p.y = Math.abs(py) < 1e-4 && amp === 0 ? 0 : py;
    if (p.x !== 0 || p.y !== 0) {
      const ps = this.parState;
      const hd = THREE.MathUtils.degToRad(this.cur.heading);
      const drift = this.cur.dist * 0.006 * p.x;
      ps.x = this.cur.x + Math.cos(hd) * drift;
      ps.z = this.cur.z - Math.sin(hd) * drift;
      ps.dist = this.cur.dist;
      ps.heading = this.cur.heading - 4 * p.x;
      this.pitchOff = THREE.MathUtils.degToRad(2.5) * p.y;
      this.apply(this.cam, ps);
      this.pitchOff = 0;
    } else this.apply(this.cam, this.cur);
    this.target.set(this.cur.x, 0, this.cur.z);
    return moving || parMoving || gsap.isTweening(this);
  }

  /** world metres per css px at the screen centre */
  metresPerPx() {
    return (2 * this.cur.dist * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / this.h;
  }
  /** rough radius of the visible ground around the target (for the vignette) */
  viewRadius() {
    const halfH = this.cur.dist * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const halfW = halfH * (this.w / this.h);
    const stretch = 1 / Math.max(0.35, Math.cos(this.polar(this.cur)));
    return Math.hypot(halfW, halfH * stretch);
  }
  snapshot(out: CamState = this.scratch) {
    return Object.assign(out, this.cur);
  }
}

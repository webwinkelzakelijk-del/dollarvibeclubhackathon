import { cellCenter, type Pt } from "@/lib/iso";

/**
 * Camera controller for the world stage. It writes ONE transform to ONE element per frame
 * (no React re-render while panning/zooming) and exposes a small imperative API that the
 * world UI and the game layer share:
 *
 *   panTo(x, y, opts)  zoomTo(z, opts)  focusCell(x, y, opts)  flyTo({x,y,z})
 *   getCamera()  onCameraChange(cb)  screenToWorld(sx, sy)  worldToScreen(wx, wy)
 *
 * Camera state: world point (x, y) sits at the centre of the viewport, at zoom z.
 */
export type CameraState = { x: number; y: number; z: number };
export type FlyOpts = { duration?: number; animate?: boolean };
type Listener = (c: CameraState) => void;

export const MIN_ZOOM = 0.12;
export const MAX_ZOOM = 3.6;

const clampZ = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class CameraController {
  private state: CameraState = { x: 0, y: 0, z: 0.6 };
  private stage: HTMLElement | null = null;
  private viewport: HTMLElement | null = null;
  private listeners = new Set<Listener>();
  private raf = 0;
  private anim: { from: CameraState; to: CameraState; start: number; dur: number; done?: () => void } | null = null;
  private inertia: { vx: number; vy: number; last: number } | null = null;
  private crispTimer = 0;
  private bounds: { minX: number; minY: number; maxX: number; maxY: number } | null = null;
  vw = 1;
  vh = 1;

  attach(viewport: HTMLElement, stage: HTMLElement) {
    this.viewport = viewport;
    this.stage = stage;
    this.measure();
    this.apply();
  }

  detach() {
    cancelAnimationFrame(this.raf);
    this.stage = null;
    this.viewport = null;
  }

  measure() {
    if (!this.viewport) return;
    const r = this.viewport.getBoundingClientRect();
    this.vw = Math.max(1, r.width);
    this.vh = Math.max(1, r.height);
  }

  /** Soft limits so the city never gets lost off-screen. */
  setBounds(b: { minX: number; minY: number; maxX: number; maxY: number } | null) {
    this.bounds = b;
  }

  get reducedMotion() {
    return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  }

  getCamera(): CameraState {
    return { ...this.state };
  }

  onCameraChange(cb: Listener): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  screenToWorld(sx: number, sy: number): Pt {
    const { x, y, z } = this.state;
    return { x: x + (sx - this.vw / 2) / z, y: y + (sy - this.vh / 2) / z };
  }

  worldToScreen(wx: number, wy: number): Pt {
    const { x, y, z } = this.state;
    return { x: (wx - x) * z + this.vw / 2, y: (wy - y) * z + this.vh / 2 };
  }

  /** Immediately set camera (cancels glides). */
  set(next: Partial<CameraState>) {
    this.anim = null;
    this.inertia = null;
    this.state = this.clamp({ ...this.state, ...next });
    this.apply();
  }

  private clamp(s: CameraState): CameraState {
    const z = clampZ(s.z);
    if (!this.bounds) return { ...s, z };
    const { minX, minY, maxX, maxY } = this.bounds;
    const padX = this.vw / 2 / z;
    const padY = this.vh / 2 / z;
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    // allow the centre to wander up to the city edge (+ a bit), never into the void
    const hx = Math.max(0, (maxX - minX) / 2 - padX * 0.2) + 200;
    const hy = Math.max(0, (maxY - minY) / 2 - padY * 0.2) + 200;
    return { x: Math.min(cx + hx, Math.max(cx - hx, s.x)), y: Math.min(cy + hy, Math.max(cy - hy, s.y)), z };
  }

  /** Pan by a screen-pixel delta (drag). */
  panBy(dxScreen: number, dyScreen: number) {
    this.anim = null;
    const { z } = this.state;
    this.state = this.clamp({ ...this.state, x: this.state.x - dxScreen / z, y: this.state.y - dyScreen / z });
    this.apply(true);
  }

  /** Zoom by a factor around a screen anchor (cursor / pinch centre). */
  zoomAt(factor: number, sx = this.vw / 2, sy = this.vh / 2) {
    this.anim = null;
    this.inertia = null;
    const before = this.screenToWorld(sx, sy);
    const z = clampZ(this.state.z * factor);
    const x = before.x - (sx - this.vw / 2) / z;
    const y = before.y - (sy - this.vh / 2) / z;
    this.state = this.clamp({ x, y, z });
    this.apply(true);
  }

  /** Release after a drag: glide on with decaying velocity (screen px / ms). */
  fling(vx: number, vy: number) {
    if (this.reducedMotion) return;
    const speed = Math.hypot(vx, vy);
    if (speed < 0.15) return;
    const cap = 3;
    const k = speed > cap ? cap / speed : 1;
    this.inertia = { vx: vx * k, vy: vy * k, last: performance.now() };
    this.loop();
  }

  stopMotion() {
    this.inertia = null;
    this.anim = null;
  }

  /** Animated camera move. Zoom interpolates in log space for a natural fly-in. */
  flyTo(target: Partial<CameraState>, opts: FlyOpts = {}): Promise<void> {
    const to = this.clamp({ ...this.state, ...target });
    this.inertia = null;
    if (opts.animate === false || this.reducedMotion) {
      this.set(to);
      return Promise.resolve();
    }
    const from = { ...this.state };
    const dist = Math.hypot((to.x - from.x) * to.z, (to.y - from.y) * to.z) + Math.abs(Math.log(to.z / from.z)) * 300;
    const dur = opts.duration ?? Math.min(1100, Math.max(420, 380 + dist * 0.35));
    return new Promise((resolve) => {
      this.anim = { from, to, start: performance.now(), dur, done: resolve };
      this.loop();
    });
  }

  panTo(x: number, y: number, opts?: FlyOpts) {
    return this.flyTo({ x, y }, opts);
  }

  zoomTo(z: number, opts?: FlyOpts & { anchor?: Pt }) {
    if (opts?.anchor) {
      const a = opts.anchor;
      const w = this.screenToWorld(a.x, a.y);
      const nz = clampZ(z);
      return this.flyTo({ z: nz, x: w.x - (a.x - this.vw / 2) / nz, y: w.y - (a.y - this.vh / 2) / nz }, opts);
    }
    return this.flyTo({ z }, opts);
  }

  /** Centre a cell. Default zoom keeps the current one. `lift` = vertical world offset (towers). */
  focusCell(x: number, y: number, opts: FlyOpts & { zoom?: number; offsetY?: number } = {}) {
    const c = cellCenter(x, y);
    return this.flyTo({ x: c.x, y: c.y + (opts.offsetY ?? 0), z: opts.zoom ?? this.state.z }, opts);
  }

  private loop() {
    cancelAnimationFrame(this.raf);
    const tick = (now: number) => {
      let active = false;
      if (this.anim) {
        const { from, to, start, dur } = this.anim;
        const t = Math.min(1, (now - start) / dur);
        const e = ease(t);
        const lz = Math.log(from.z) + (Math.log(to.z) - Math.log(from.z)) * e;
        // keep the target point stable-looking while zooming: lerp in screen space of the target zoom
        this.state = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, z: Math.exp(lz) };
        if (t >= 1) {
          const done = this.anim.done;
          this.anim = null;
          this.state = to;
          done?.();
        } else active = true;
      } else if (this.inertia) {
        const dt = Math.min(48, now - this.inertia.last);
        this.inertia.last = now;
        const { z } = this.state;
        this.state = this.clamp({ ...this.state, x: this.state.x - (this.inertia.vx * dt) / z, y: this.state.y - (this.inertia.vy * dt) / z });
        const decay = Math.pow(0.992, dt);
        this.inertia.vx *= decay;
        this.inertia.vy *= decay;
        if (Math.hypot(this.inertia.vx, this.inertia.vy) < 0.02) this.inertia = null;
        else active = true;
      }
      this.apply(true);
      if (active) this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  /**
   * Write the transform. While moving we hint `will-change: transform` (GPU layer, 60fps);
   * shortly after the camera rests we drop it so the browser re-rasterises the art crisply.
   */
  private apply(moving = false) {
    const s = this.stage;
    if (s) {
      const { x, y, z } = this.state;
      const tx = this.vw / 2 - x * z;
      const ty = this.vh / 2 - y * z;
      s.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${z.toFixed(5)})`;
      s.style.setProperty("--iz", (1 / z).toFixed(5));
      if (moving) {
        if (!s.classList.contains("is-moving")) s.classList.add("is-moving");
        clearTimeout(this.crispTimer);
        this.crispTimer = window.setTimeout(() => s.classList.remove("is-moving"), 180);
      }
    }
    for (const l of this.listeners) l(this.state);
  }
}

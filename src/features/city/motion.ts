"use client";
import type { WorldApi } from "@/extensions/types";

/**
 * Lane K — one shared motion switch for every mover (cars, pods, boats, maglev).
 * Movers are Web Animations on `transform` only (compositor thread, no rAF, no layout).
 * Everything pauses while the tab is hidden or the camera is zoomed far out.
 */
const anims = new Set<Animation>();
let paused = false;
let refs = 0;
let off: (() => void) | null = null;

export function track(a: Animation): () => void {
  anims.add(a);
  if (paused) a.pause();
  return () => {
    a.cancel();
    anims.delete(a);
  };
}

function setPaused(p: boolean) {
  if (p === paused) return;
  paused = p;
  for (const a of anims) {
    if (p) a.pause();
    else a.play();
  }
  if (typeof document !== "undefined") document.documentElement.toggleAttribute("data-vtk-paused", p);
}

export const FAR_ZOOM = 0.28;

export function startMotionWatch(world: WorldApi): () => void {
  refs++;
  if (!off && typeof document !== "undefined") {
    let zoom = world.camera.get().zoom;
    const apply = () => setPaused(document.hidden || zoom < FAR_ZOOM);
    const offCam = world.camera.onChange((c) => {
      const crossed = c.zoom < FAR_ZOOM !== zoom < FAR_ZOOM;
      zoom = c.zoom;
      if (crossed) apply();
    });
    document.addEventListener("visibilitychange", apply);
    apply();
    off = () => {
      offCam();
      document.removeEventListener("visibilitychange", apply);
    };
  }
  return () => {
    refs--;
    if (refs === 0 && off) {
      off();
      off = null;
    }
  };
}

export type Seg = { a: [number, number]; b: [number, number] };

/** Move `el` back and forth / along a straight segment forever. `z` lifts it (altitude, px). */
export function moveAlong(el: HTMLElement, seg: Seg, o: { speed: number; z?: number; reverse?: boolean; phase?: number; inner?: HTMLElement | null }): () => void {
  const [a, b] = o.reverse ? [seg.b, seg.a] : [seg.a, seg.b];
  const z = o.z ?? 0;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const duration = Math.max(2000, (len / o.speed) * 1000);
  const ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  if (o.inner) o.inner.style.transform = `rotate(${ang.toFixed(1)}deg)`;
  const anim = el.animate(
    [
      { transform: `translate(${a[0].toFixed(1)}px, ${(a[1] - z).toFixed(1)}px)`, opacity: 0 },
      { transform: `translate(${(a[0] + (b[0] - a[0]) * 0.06).toFixed(1)}px, ${(a[1] + (b[1] - a[1]) * 0.06 - z).toFixed(1)}px)`, opacity: 1, offset: 0.06 },
      { transform: `translate(${(a[0] + (b[0] - a[0]) * 0.94).toFixed(1)}px, ${(a[1] + (b[1] - a[1]) * 0.94 - z).toFixed(1)}px)`, opacity: 1, offset: 0.94 },
      { transform: `translate(${b[0].toFixed(1)}px, ${(b[1] - z).toFixed(1)}px)`, opacity: 0 },
    ],
    { duration, iterations: Infinity, delay: -(o.phase ?? Math.random()) * duration, easing: "linear" },
  );
  return track(anim);
}

/** Closed loop through points (maglev). The inner element turns at every corner. */
export function moveLoop(el: HTMLElement, pts: [number, number][], o: { speed: number; z?: number; inner?: HTMLElement | null }): () => void {
  const z = o.z ?? 0;
  const loop = [...pts, pts[0]];
  const lens = loop.slice(1).map((p, i) => Math.hypot(p[0] - loop[i][0], p[1] - loop[i][1]));
  const total = lens.reduce((s, l) => s + l, 0);
  const frames: Keyframe[] = [];
  let acc = 0;
  for (let i = 0; i < lens.length; i++) {
    const p = loop[i];
    const q = loop[i + 1];
    const ang = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI;
    const t = (x: number, y: number) => `translate(${x.toFixed(1)}px, ${(y - z).toFixed(1)}px) rotate(${ang.toFixed(1)}deg)`;
    frames.push({ transform: t(p[0], p[1]), offset: acc / total });
    acc += lens[i];
    frames.push({ transform: t(q[0], q[1]), offset: Math.min(1, acc / total - 1e-4) });
  }
  frames[frames.length - 1].offset = 1;
  void o.inner;
  const duration = (total / o.speed) * 1000;
  return track(el.animate(frames, { duration, iterations: Infinity, delay: -Math.random() * duration, easing: "linear" }));
}

export type Quality = "low" | "medium" | "high";
export function density(q: Quality | undefined): number {
  return q === "low" ? 0 : q === "high" ? 1 : 0.34;
}

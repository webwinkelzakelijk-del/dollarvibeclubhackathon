import * as THREE from "three";
import type { Rect } from "./atlases";

/**
 * T-2 — living storefront signs, like real LED / lightbox ad boards.
 * Every animated sign is a quad whose vertices carry the atlas rects of its 3 states (logo + name,
 * tagline, call to action / metric). ONE shared ShaderMaterial samples the shared sign atlas and does
 * all the motion on the GPU from a single clock uniform: a horizontal slide to the next state every
 * 8 s, an LED-ticker step for long taglines, a soft light sweep. The atlas is drawn once per brand
 * (never per frame); per frame only `uTime` changes (no allocations). Quality "low": static signs.
 * Window screens use the same material with a 4 s slideshow. All motion sits in a 0.75 s window at
 * the end of each 4 s beat, so between windows nothing changes and the host may stop rendering;
 * `SignMotion` requests frames only inside those windows (render on demand, paused when hidden).
 */
/** motion beat (s) and the moving part at the end of each beat (s): signs change state every 2 beats, screens every beat */
export const BEAT = 4;
export const MOTION = 0.75;

export type SignAnimUniforms = { map: { value: THREE.Texture }; uTime: { value: number }; uNight: { value: number }; uAnim: { value: number } };

const VERT = /* glsl */ `
attribute vec2 aLocal;
attribute vec4 aR0;
attribute vec4 aR1;
attribute vec4 aR2;
attribute vec3 aMeta; // x: phase 0..1, y: state 1 is a ticker (double-width slot), z: 1 = window slideshow
varying vec2 vL;
varying vec4 vR0;
varying vec4 vR1;
varying vec4 vR2;
varying vec3 vM;
void main() {
  vL = aLocal; vR0 = aR0; vR1 = aR1; vR2 = aR2; vM = aMeta;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
uniform sampler2D map;
uniform float uTime;
uniform float uNight;
uniform float uAnim;
varying vec2 vL;
varying vec4 vR0;
varying vec4 vR1;
varying vec4 vR2;
varying vec3 vM;
vec3 stateColor(float i, vec2 l, float lt) {
  vec4 r = i < 0.5 ? vR0 : (i < 1.5 ? vR1 : vR2);
  float u = l.x;
  // LED ticker: long taglines step to their second half mid-state (inside the shared motion window)
  if (i > 0.5 && i < 1.5 && vM.y > 0.5) u = l.x * 0.5 + 0.5 * smoothstep(WIN_START, WIN, lt);
  return texture2D(map, vec2(mix(r.x, r.z, u), mix(r.y, r.w, l.y))).rgb;
}
void main() {
  // every motion happens in the last 0.75 s of each 4 s beat (all boards in sync, like one ad network):
  // between windows the picture is static, so the host can render on demand (no idle frames)
  float period = vM.z > 0.5 ? WIN : 2.0 * WIN;
  float t = uTime * uAnim;
  float cyc = mod(t, period * 3.0);
  float s = mod(floor(cyc / period) + floor(vM.x * 3.0), 3.0); // phase = starting state (neighbours differ)
  float lt = mod(cyc, period);
  float k = uAnim * smoothstep(period - 0.75, period, lt);
  float n = s > 1.5 ? 0.0 : s + 1.0;
  float sh = vL.x + k;
  vec3 c = sh < 1.0 ? stateColor(s, vec2(sh, vL.y), lt) : stateColor(n, vec2(sh - 1.0, vL.y), 0.0);
  // soft light sweep across the board, once per beat
  float b = mod(t, WIN);
  float sw = (b - WIN_START) / 0.75 * 1.8 - 0.4;
  float band = step(WIN_START, b) * (1.0 - smoothstep(0.0, 0.08, abs(vL.x - sw - (vL.y - 0.5) * 0.2))) * 0.16 * uAnim;
  c += band;
  c *= 0.9 + 0.22 * uNight; // lit at night, never clipped
  gl_FragColor = vec4(min(c, vec3(0.98)), 1.0);
  #include <colorspace_fragment>
}`;

export function createSignAnimMaterial(map: THREE.Texture): { material: THREE.ShaderMaterial; uniforms: SignAnimUniforms } {
  const uniforms: SignAnimUniforms = { map: { value: map }, uTime: { value: 0 }, uNight: { value: 0 }, uAnim: { value: 1 } };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, defines: { WIN: BEAT.toFixed(2), WIN_START: (BEAT - MOTION).toFixed(2) } });
  material.name = "storefront-sign-anim";
  return { material, uniforms };
}

/** A +Z-facing animated quad (local frame) carrying its 3 state rects. */
export function animQuad(x0: number, y0: number, x1: number, y1: number, z: number, rects: [Rect, Rect, Rect], opts: { phase: number; ticker?: boolean; slideshow?: boolean }): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  g.setAttribute("aLocal", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  const rep = (r: Rect) => new THREE.Float32BufferAttribute([...r, ...r, ...r, ...r], 4);
  g.setAttribute("aR0", rep(rects[0]));
  g.setAttribute("aR1", rep(rects[1]));
  g.setAttribute("aR2", rep(rects[2]));
  const m = [opts.phase, opts.ticker ? 1 : 0, opts.slideshow ? 1 : 0];
  g.setAttribute("aMeta", new THREE.Float32BufferAttribute([...m, ...m, ...m, ...m], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

/** Shared clock: set once per rendered frame from any animated mesh's onBeforeRender (no allocation). */
export function clockHook(u: SignAnimUniforms) {
  return () => {
    u.uTime.value = performance.now() / 1000;
  };
}

/**
 * Render-on-demand driver: asks the host for frames only during the 0.75 s motion window of each beat,
 * sleeps (one timer) in between and while the tab is hidden. One per kit; the rAF callback is pre-bound
 * (no per-frame allocations).
 */
export class SignMotion {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private raf = 0;
  private until = 0;
  private on = false;
  constructor(private request: () => void) {}
  private frame = (now: number) => {
    this.raf = 0;
    if (!this.on) return;
    this.request();
    if (now < this.until) this.raf = requestAnimationFrame(this.frame);
    else {
      this.request(); // settle on the exact end state
      this.schedule();
    }
  };
  private wake = () => {
    this.timer = null;
    if (!this.on || (typeof document !== "undefined" && document.hidden)) return;
    const t = performance.now();
    this.until = t + (BEAT * 1000 - (t % (BEAT * 1000))) + 60; // through the end of this beat
    this.raf = requestAnimationFrame(this.frame);
  };
  private schedule() {
    if (!this.on || this.timer || this.raf) return;
    const t = performance.now() % (BEAT * 1000);
    const start = (BEAT - MOTION) * 1000;
    this.timer = setTimeout(this.wake, t < start ? start - t : BEAT * 1000 - t + start);
  }
  private vis = () => {
    if (typeof document !== "undefined" && !document.hidden) this.schedule();
  };
  start() {
    if (this.on || typeof window === "undefined") return;
    this.on = true;
    document.addEventListener("visibilitychange", this.vis);
    this.schedule();
  }
  stop() {
    this.on = false;
    if (this.timer) clearTimeout(this.timer);
    if (this.raf) cancelAnimationFrame(this.raf);
    this.timer = null;
    this.raf = 0;
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this.vis);
  }
}

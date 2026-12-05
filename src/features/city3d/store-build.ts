import * as THREE from "three";
import type { TerraceSlot } from "@/lib/terraces";
import { TERRACE } from "@/lib/terraces";
import { withClip } from "./fx";

/**
 * T-1 — live construction of a storefront in the terrace mall (admin approves a new room):
 *   1. a brand-colour HOARDING ("COMING SOON · NAME") rises across the opening, a steel SCAFFOLD
 *      appears in front of the facade;
 *   2. behind it the storefront is built bottom-up (clip plane) with a soft work-light glow;
 *   3. the hoarding drops, the scaffold fades away;
 *   4. the SIGN LIGHTS UP (sign materials ramp from dark to full) with a gold flash on the fascia.
 * Vote growth ("grow"): a gold light sweep up the facade while the storefront renderer plays its own
 * tier animation (taller facade, mezzanine, bigger sign).
 * Same interface as fx.ts Construction (group, update -> done, skip, dispose). Timed by wall clock. No per-frame allocations.
 */
export type BuildFx = { readonly group: THREE.Group; done: boolean; update(dt: number): boolean; skip(): void; dispose(): void };

const ease = (t: number) => t * t * (3 - 2 * t);
const seg = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));

function hoardingTexture(name: string, brand: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = brand;
  g.fillRect(0, 0, 512, 256);
  // diagonal safety stripes along the bottom
  g.save();
  g.beginPath();
  g.rect(0, 214, 512, 42);
  g.clip();
  for (let x = -60; x < 560; x += 36) {
    g.fillStyle = (x / 36) % 2 ? "#10151d" : "#f2c06b";
    g.beginPath();
    g.moveTo(x, 256);
    g.lineTo(x + 18, 256);
    g.lineTo(x + 60, 214);
    g.lineTo(x + 42, 214);
    g.fill();
  }
  g.restore();
  const font = (typeof document !== "undefined" && getComputedStyle(document.body).getPropertyValue("--font-geist-sans").trim()) || "Inter, system-ui, sans-serif";
  g.fillStyle = "rgba(16,21,29,0.82)";
  g.fillRect(36, 44, 440, 140);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#f2c06b";
  g.font = `800 30px ${font}`;
  g.fillText("COMING SOON", 256, 84);
  g.fillStyle = "#ffffff";
  let size = 50;
  const label = name.toUpperCase();
  do {
    g.font = `800 ${size}px ${font}`;
    size -= 2;
  } while (g.measureText(label).width > 400 && size > 18);
  g.fillText(label, 256, 142);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** soft elliptical falloff (shared): glows and flashes without hard edges */
let softTex: THREE.CanvasTexture | null = null;
function soft(): THREE.CanvasTexture {
  if (softTex) return softTex;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 64;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(64, 32, 0, 64, 32, 64);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.45, "rgba(255,255,255,0.45)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.setTransform(1, 0, 0, 0.5, 0, 16);
  g.fillStyle = grd;
  g.fillRect(0, -32, 128, 128);
  softTex = new THREE.CanvasTexture(c);
  return softTex;
}

export class StoreBuild implements BuildFx {
  readonly group = new THREE.Group();
  done = false;
  private t = 0;
  /** scripted sequence: driven by wall-clock time (performance.now), so it stays in sync with the host's
   *  ticker on slow machines; the framework's dt clamp is for per-frame physics / smoothing */
  private readonly t0 = performance.now();
  private skipped = false;
  private readonly total: number;
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
  private owned: THREE.Material[] = [];
  private signMats: { m: THREE.MeshBasicMaterial; c: THREE.Color }[] = [];
  private disposables: { dispose(): void }[] = [];
  private hoarding: THREE.Mesh | null = null;
  private scaffold: THREE.LineSegments | null = null;
  private scaffoldMat: THREE.LineBasicMaterial | null = null;
  private glow: THREE.Mesh;
  private glowMat: THREE.MeshBasicMaterial;
  private flash: THREE.Mesh;
  private flashMat: THREE.MeshBasicMaterial;
  private readonly y0: number;
  private readonly y1: number;
  private readonly yFrom: number;

  /**
   * @param storefront the rendered storefront (world-positioned); taken over until the sequence ends
   * @param topY       top of the finished storefront (world y)
   * @param from       grow: the old top (the sweep starts there)
   */
  constructor(
    private storefront: THREE.Object3D,
    slot: TerraceSlot,
    topY: number,
    brand: string,
    name: string,
    quality: "low" | "medium" | "high",
    private readonly mode: "build" | "grow" = "build",
    from?: number,
  ) {
    this.total = mode === "grow" ? 1.2 : quality === "low" ? 1.2 : 4.2;
    this.group.name = mode === "grow" ? "store-grow" : "store-build";
    this.y0 = slot.position.y;
    this.y1 = topY;
    this.yFrom = from ?? slot.position.y;
    const W = slot.width;
    const D = TERRACE.unitDepth;

    // the slot's local frame (u along the wall, z outward from the glass line), like the storefront renderers
    const local = new THREE.Group();
    local.position.set(slot.position.x, slot.position.y, slot.position.z);
    if (slot.facing === "+x") local.rotation.y = Math.PI / 2;
    this.group.add(local);

    if (mode === "build") {
      // the storefront is clipped (revealed bottom-up); its sign materials start dark
      this.owned = withClip(storefront, this.plane);
      this.plane.constant = this.y0;
      storefront.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | undefined;
        if (m && (m as THREE.MeshBasicMaterial).isMeshBasicMaterial && (m as THREE.MeshBasicMaterial).map) {
          const mb = m as THREE.MeshBasicMaterial;
          this.signMats.push({ m: mb, c: mb.color.clone() });
          mb.color.copy(this.signMats[this.signMats.length - 1].c).multiplyScalar(0.12);
        }
      });
      this.group.add(storefront);

      // hoarding across the whole opening + fascia, 6 cm in front of the glass line
      const hTex = hoardingTexture(name, brand);
      const hg = new THREE.PlaneGeometry(W - 0.06, Math.min(TERRACE.ceiling - 0.02, topY - slot.position.y));
      hg.translate(0, hg.parameters.height / 2, 0);
      const hm = new THREE.MeshBasicMaterial({ map: hTex, toneMapped: false });
      this.hoarding = new THREE.Mesh(hg, hm);
      this.hoarding.position.z = 0.06;
      this.hoarding.scale.y = 0.001;
      this.hoarding.renderOrder = 5;
      local.add(this.hoarding);
      this.disposables.push(hg, hm, hTex);

      // scaffold: standards every ~0.5, ledgers every 0.3, braces, 14 cm in front of the facade
      const pts: number[] = [];
      const top = topY - slot.position.y + 0.08;
      const n = Math.max(2, Math.round(W / 0.5));
      const us: number[] = [];
      for (let i = 0; i <= n; i++) us.push(-W / 2 + (W * i) / n);
      for (const u of us) pts.push(u, 0, 0.14, u, top, 0.14, u, 0, 0.32, u, top, 0.32);
      for (let y = 0.3; y < top; y += 0.3) {
        pts.push(-W / 2, y, 0.14, W / 2, y, 0.14, -W / 2, y, 0.32, W / 2, y, 0.32);
        for (const u of us) pts.push(u, y, 0.14, u, y, 0.32);
      }
      for (let i = 0; i < n; i++) for (let y = 0; y + 0.3 < top; y += 0.6) pts.push(us[i], y, 0.32, us[i + 1], y + 0.3, 0.32);
      const sg = new THREE.BufferGeometry();
      sg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      this.scaffoldMat = new THREE.LineBasicMaterial({ color: "#c9ced4", transparent: true, opacity: 0 });
      this.scaffold = new THREE.LineSegments(sg, this.scaffoldMat);
      local.add(this.scaffold);
      this.disposables.push(sg, this.scaffoldMat);
    }

    // work light / growth sweep: a soft additive band moving up the facade
    const gg = new THREE.PlaneGeometry(W + 0.6, 0.5);
    this.glowMat = new THREE.MeshBasicMaterial({ map: soft(), color: mode === "grow" ? "#f2c06b" : "#ffe2b0", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.glow = new THREE.Mesh(gg, this.glowMat);
    this.glow.position.z = 0.1;
    this.glow.renderOrder = 6;
    local.add(this.glow);
    // the fascia flash when the sign lights up
    const fg = new THREE.PlaneGeometry(W + 0.8, TERRACE.fasciaHeight + 0.6);
    this.flashMat = new THREE.MeshBasicMaterial({ map: soft(), color: "#f2c06b", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.flash = new THREE.Mesh(fg, this.flashMat);
    this.flash.position.set(0, topY - slot.position.y - TERRACE.fasciaHeight / 2, 0.12);
    this.flash.renderOrder = 6;
    local.add(this.flash);
    this.disposables.push(gg, this.glowMat, fg, this.flashMat);
    void D;
    this.update(0);
  }

  /** ms left in the sequence (wall clock) */
  remainingMs(): number {
    return this.skipped ? 0 : Math.max(0, this.total * 1000 - (performance.now() - this.t0));
  }

  skip() {
    this.skipped = true;
    this.update(0);
  }

  /** advance; true when finished */
  update(dt: number): boolean {
    if (this.done) return true;
    void dt;
    this.t = this.skipped ? this.total : Math.min(this.total, (performance.now() - this.t0) / 1000);
    const k = this.t / this.total;
    const H = this.y1 - this.y0;
    if (this.mode === "grow") {
      // sweep from the old top to the new top, then the fascia flashes
      const s = ease(seg(k, 0, 0.75));
      this.glow.position.y = this.yFrom - this.y0 + (this.y1 - this.yFrom) * s;
      this.glowMat.opacity = 0.45 * Math.sin(Math.PI * seg(k, 0, 0.8));
      this.flashMat.opacity = 0.45 * Math.sin(Math.PI * seg(k, 0.65, 1));
    } else {
      // 1. hoarding rises + scaffold fades in
      const a = ease(seg(k, 0, 0.14));
      // 3. hoarding drops, scaffold fades out
      const d = ease(seg(k, 0.74, 0.86));
      if (this.hoarding) {
        this.hoarding.scale.y = Math.max(0.001, a * (1 - d));
        this.hoarding.visible = this.hoarding.scale.y > 0.002;
      }
      if (this.scaffoldMat && this.scaffold) {
        this.scaffoldMat.opacity = 0.9 * a * (1 - d);
        this.scaffold.visible = this.scaffoldMat.opacity > 0.01;
      }
      // 2. the storefront is built bottom-up behind the hoarding, a work light rides the build line
      const b = ease(seg(k, 0.12, 0.74));
      this.plane.constant = this.y0 + (H + 0.05) * b;
      this.glow.position.y = H * b;
      this.glowMat.opacity = 0.5 * Math.sin(Math.PI * seg(k, 0.12, 0.76));
      // 4. the sign lights up with a flash
      const l = ease(seg(k, 0.84, 0.97));
      for (const s of this.signMats) s.m.color.copy(s.c).multiplyScalar(0.12 + 0.88 * l);
      this.flashMat.opacity = 0.6 * Math.sin(Math.PI * seg(k, 0.84, 1));
    }
    if (this.t >= this.total) this.done = true;
    return this.done;
  }

  /** releases the sequence; the storefront object is handed back to the caller (re-rendered by the city) */
  dispose() {
    for (const s of this.signMats) s.m.color.copy(s.c);
    this.group.remove(this.storefront);
    this.owned.forEach((m) => m.dispose());
    this.disposables.forEach((x) => x.dispose());
    this.group.removeFromParent();
  }
}

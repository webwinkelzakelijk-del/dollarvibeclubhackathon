/**
 * D-1 — baked soft ground AO for the maquette (every tier; the only depth cue on tiers 0-1): every footprint of the
 * filler city + the brand towers drawn into one Canvas2D map over the slab, blurred, uploaded once (+ again only
 * when the brands change). The terrain darkens the cream base around each building by it (dnAO in glsl.ts).
 */
import * as THREE from "three";

const SIZE = 1024;

export type GroundAO = {
  /** (re)bake from the current scene; cheap enough for an idle callback (a few ms) */
  bake: () => boolean;
  /** a stamp of what the bake saw (filler count + block matrix version) */
  stamp: () => string;
  texture: THREE.CanvasTexture | null;
  dispose: () => void;
};

export function createGroundAO(scene: THREE.Scene, half: number): GroundAO {
  const canvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  if (canvas) canvas.width = canvas.height = SIZE;
  const ctx = canvas?.getContext("2d") ?? null;
  const tex = canvas ? new THREE.CanvasTexture(canvas) : null;
  if (tex) {
    tex.colorSpace = THREE.NoColorSpace;
    tex.flipY = false; // canvas row 0 = z -half = uv.y 0 (the shader maps xz / (2 half) + 0.5)
    tex.generateMipmaps = false;
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  const k = SIZE / (2 * half);
  const toPx = (v: number) => (v + half) * k;
  const m4 = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();

  const fillers = () => scene.getObjectByName("holo-city:fillers") as THREE.Mesh | undefined;
  const blocks = () => scene.getObjectByName("holo-blocks:buildings") as THREE.InstancedMesh | undefined;
  const stamp = () => {
    const f = fillers();
    const b = blocks();
    const fc = f ? ((f.geometry as THREE.InstancedBufferGeometry).instanceCount ?? (f as THREE.InstancedMesh).count ?? 0) : -1;
    return `${f ? f.uuid : "-"}:${fc}:${b ? `${b.uuid}:${b.instanceMatrix.version}:${b.count}` : "-"}`;
  };

  /** the footprints are drawn sharp into a scratch canvas, then blurred ONCE onto the AO map per pass (a filter per
   *  rect would mean thousands of blurs: seconds of main-thread work) */
  const scratch = canvas ? document.createElement("canvas") : null;
  if (scratch) scratch.width = scratch.height = SIZE;
  const sctx = scratch?.getContext("2d") ?? null;
  const rect = (x: number, z: number, rot: number, w: number, d: number, a: number) => {
    if (!sctx) return;
    const cx = toPx(x);
    const cz = toPx(z);
    const c = Math.cos(rot);
    const sn = Math.sin(rot);
    sctx.setTransform(c, sn, -sn, c, cx, cz);
    sctx.globalAlpha = a;
    const pw = w * k;
    const pd = d * k;
    sctx.fillRect(-pw / 2, -pd / 2, pw, pd);
  };

  return {
    texture: tex,
    stamp,
    bake: () => {
      if (!ctx || !tex) return false;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.filter = "none";
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, SIZE, SIZE);
      ctx.fillStyle = "#fff";
      // a soft halo first (wide, faint), then the contact shadow (tight, darker)
      const pass = (grow: number, blur: number, alpha: number) => {
        if (!sctx || !scratch) return;
        sctx.setTransform(1, 0, 0, 1, 0, 0);
        sctx.globalAlpha = 1;
        sctx.clearRect(0, 0, SIZE, SIZE);
        sctx.fillStyle = "#fff";
        const f = fillers();
        const g = f?.geometry as THREE.InstancedBufferGeometry | undefined;
        const aA = g?.getAttribute("aA") as THREE.InstancedBufferAttribute | undefined;
        const aB = g?.getAttribute("aB") as THREE.InstancedBufferAttribute | undefined;
        if (aA && aB) {
          const n = Math.min(aA.count, g?.instanceCount ?? aA.count);
          const A = aA.array as Float32Array;
          const B = aB.array as Float32Array;
          for (let i = 0; i < n; i++) {
            if (B[i * 4 + 3] > 0.5) continue; // hidden (brand plot)
            const h = A[i * 4 + 3];
            rect(A[i * 4], A[i * 4 + 1], A[i * 4 + 2], B[i * 4] + grow, B[i * 4 + 1] + grow, alpha * Math.min(1, 0.45 + h / 22));
          }
        }
        const b = blocks();
        if (b) {
          const n = b.count;
          for (let i = 0; i < n; i++) {
            b.getMatrixAt(i, m4);
            m4.decompose(p, q, s);
            if (s.y < 0.5 || s.x < 0.5) continue;
            rect(p.x, p.z, 0, s.x + grow * 1.5, s.z + grow * 1.5, alpha);
          }
        }
        sctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "lighter";
        ctx.filter = `blur(${blur}px)`;
        ctx.drawImage(scratch, 0, 0);
        ctx.filter = "none";
        ctx.globalCompositeOperation = "source-over";
      };
      pass(10, 6, 0.32);
      pass(2, 2, 0.6);
      ctx.filter = "none";
      tex.needsUpdate = true;
      return true;
    },
    dispose: () => {
      tex?.dispose();
    },
  };
}

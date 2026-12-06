/**
 * R-1 — screen slots: one plane + one material each. Owner media (image / card) by default; R-3's shared screen or
 * webcam (a <video>) / any canvas / image / video URL as a texture on demand. Used by both space builders.
 */
import * as THREE from "three";
import { makeScreen, type SpaceUniforms } from "./materials";
import type { ScreenSource, SpaceSlot } from "./types";

type Defaults = (def: SpaceSlot) => { canvas?: () => HTMLCanvasElement; image?: string } | null;

export function createScreens(group: THREE.Group, slots: SpaceSlot[], u: SpaceUniforms, defaults: Defaults) {
  let disposed = false;
  type Slot = { def: SpaceSlot; mesh: THREE.Mesh; mat: THREE.ShaderMaterial; tex: THREE.Texture | null; video: HTMLVideoElement | null; own: boolean; cv: HTMLCanvasElement | null };
  const screenSlots = new Map<string, Slot>();
  const fitFor = (mat: THREE.ShaderMaterial, def: SpaceSlot, aw: number, ah: number) => {
    const sa = def.w / def.h;
    const ia = aw / Math.max(1, ah);
    const f = mat.uniforms.uFit.value as THREE.Vector4;
    if (!(ia > 0)) f.set(1, 1, 0, 0);
    else if (ia > sa) f.set(1, sa / ia, 0, (1 - sa / ia) / 2);
    else f.set(ia / sa, 1, (1 - ia / sa) / 2, 0);
  };
  for (const def of slots) {
    const mat = makeScreen(u);
    const g = new THREE.PlaneGeometry(def.w, def.h);
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.set(def.x, def.y, def.z);
    mesh.rotation.y = def.heading;
    mesh.renderOrder = 1;
    group.add(mesh);
    const sl: Slot = { def, mesh, mat, tex: null, video: null, own: true, cv: null };
    screenSlots.set(def.id, sl);
  }
  const clearSlot = (sl: Slot) => {
    if (sl.own) sl.tex?.dispose();
    if (sl.video && sl.own) {
      sl.video.pause();
      sl.video.removeAttribute("src");
      sl.video.load();
    }
    sl.tex = null;
    sl.video = null;
    sl.mat.uniforms.uMap.value = null;
    sl.mat.uniforms.uHas.value = 0;
    sl.mat.uniforms.uLive.value = 0;
  };
  const setScreenSource = (slotId: string, src: ScreenSource, opts: { label?: string; mirror?: boolean } = {}) => {
    const sl = screenSlots.get(slotId);
    if (!sl) return;
    clearSlot(sl);
    const m = sl.mat.uniforms;
    sl.mesh.visible = true;
    m.uMirror.value = opts.mirror ? 1 : 0;
    if (src == null) {
      // back to the owner media / default card (none: hide the plane, the space shows its own media)
      const d = defaults(sl.def);
      if (!d?.canvas) {
        sl.mesh.visible = false;
        return;
      }
      const cv = (sl.cv ??= d.canvas());
      const t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace;
      sl.tex = t;
      sl.own = true;
      m.uMap.value = t;
      m.uHas.value = 1;
      fitFor(sl.mat, sl.def, cv.width, cv.height);
      if (d?.image) setScreenImage(sl, d.image);
      return;
    }
    if (typeof src === "string") {
      if (/\.(mp4|webm|m3u8)(\?|$)/i.test(src)) {
        const v = document.createElement("video");
        v.muted = true;
        v.loop = true;
        v.playsInline = true;
        v.crossOrigin = "anonymous";
        v.src = src;
        void v.play().catch(() => {});
        attachVideo(sl, v, true);
      } else setScreenImage(sl, src);
      return;
    }
    if (src instanceof HTMLVideoElement) attachVideo(sl, src, false);
    else if (src instanceof HTMLCanvasElement) {
      const t = new THREE.CanvasTexture(src);
      t.colorSpace = THREE.SRGBColorSpace;
      sl.tex = t;
      sl.own = true;
      m.uMap.value = t;
      m.uHas.value = 1;
      m.uLive.value = 1;
      fitFor(sl.mat, sl.def, src.width, src.height);
    } else if (src instanceof HTMLImageElement) {
      const t = new THREE.Texture(src);
      t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      sl.tex = t;
      sl.own = true;
      m.uMap.value = t;
      m.uHas.value = 1;
      fitFor(sl.mat, sl.def, src.naturalWidth, src.naturalHeight);
    }
  };
  function setScreenImage(sl: Slot, url: string) {
    const img = new Image();
    img.decoding = "async";
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (disposed) return;
      if (sl.video) return; // a live feed took the slot meanwhile
      const t = new THREE.Texture(img);
      t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      if (sl.own) sl.tex?.dispose();
      sl.tex = t;
      sl.own = true;
      sl.mat.uniforms.uMap.value = t;
      sl.mat.uniforms.uHas.value = 1;
      fitFor(sl.mat, sl.def, img.naturalWidth || 512, img.naturalHeight || 512);
    };
    img.src = url;
  }
  function attachVideo(sl: Slot, v: HTMLVideoElement, own: boolean) {
    const t = new THREE.VideoTexture(v);
    t.colorSpace = THREE.SRGBColorSpace;
    sl.tex = t;
    sl.video = v;
    sl.own = own;
    sl.mat.uniforms.uMap.value = t;
    sl.mat.uniforms.uHas.value = 1;
    sl.mat.uniforms.uLive.value = 1;
    const fit = () => fitFor(sl.mat, sl.def, v.videoWidth || 16, v.videoHeight || 9);
    fit();
    v.addEventListener("loadedmetadata", fit, { once: true });
    v.addEventListener("resize", fit);
  }

  for (const def of slots) setScreenSource(def.id, null);
  return {
    set: setScreenSource,
    liveVideo: () => {
      for (const sl of screenSlots.values()) if (sl.video && !sl.video.paused && sl.mesh.visible) return true;
      return false;
    },
    dispose: () => {
      disposed = true;
      for (const sl of screenSlots.values()) {
        clearSlot(sl);
        sl.mesh.geometry.dispose();
        sl.mat.dispose();
        group.remove(sl.mesh);
      }
    },
  };
}

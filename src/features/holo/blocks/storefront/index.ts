/**
 * STOREFRONT LAYER — every brand building as a unique storefront, drawn in 2 instanced calls for the whole city:
 * one InstancedMesh of boxes + one of tapered cylinders, both with the same ShaderMaterial (./shaders).
 *
 *   const sf = createStorefronts({ cell, uniforms });   // shares the blocks layer's uniforms (time, reveal, focus…)
 *   root.add(...sf.ensure(cap));                         // capacity in buildings (re-call when it grows)
 *   sf.shape(slot, spec, base, w, d, h, crownH)          // a building's parts (on create / vote growth / restyle)
 *   sf.state(slot, hover, build, gold, dim, ghost, flash, baseY, topH)   // cheap per-building state (float texture)
 *   sf.flush()                                           // upload what changed (update ranges, no full re-uploads)
 *
 * Textures: the CC0 detail atlas (public/city3d/tex/holo-storefront-detail.webp, 512 px RGBA, ambientCG), the room
 * art crops for the display windows (thumbnails drawn into one canvas atlas, loaded lazily on the first mid zoom),
 * the brand sign atlas of the blocks layer (fascia + rooftop billboard) and a small extras atlas (ON AIR, OPEN…).
 * Zero per-frame allocations: the sink writes straight into the typed arrays.
 */
import * as THREE from "three";
import { STORE_FRAG, STORE_VERT } from "./shaders";
import { MAX_BOX, MAX_CYL, writeStore, type Common, type Pal, type PartSink, type RGB } from "./kit";
import { EXTRA_TEXT, type StoreSpec } from "./archetypes";

export { storeSpec, archetypeOf, ARCH_NAMES, type StoreSpec } from "./archetypes";
export { shopBand } from "./kit";

export const DETAIL_URL = "/city3d/tex/holo-storefront-detail.webp";
/** art atlas slot (2:1 crop of the room thumbnail) */
const ART_W = 192;
const ART_H = 96;
const ART_COLS = 8;

type U<T = unknown> = { value: T };
export type StorefrontUniforms = {
  uTime: U<number>;
  uGain: U<number>;
  uReveal: U<number>;
  uLift: U<number>;
  uFocus: U<number>;
  uCutIdx: U<number>;
  uCutY: U<number>;
  uFocusDist: U<number>;
  uDayLight: U<THREE.Vector4>;
  uSunDir: U<THREE.Vector3>;
  uSunCol: U<THREE.Color>;
  uAmbCol: U<THREE.Color>;
  uSign: U<THREE.Texture | null>;
  season: Record<string, U>;
};

const hex = (h: string): RGB => {
  const c = new THREE.Color(h);
  return { r: c.r, g: c.g, b: c.b };
};

export function createStorefronts(opts: { cell: number; uniforms: StorefrontUniforms; tier: number; lod: { mid: number; near: number } }) {
  const k = opts.cell / 40;
  const U0 = opts.uniforms;
  const C: Common = {
    dark: hex("#1A212B"), metal: hex("#8E979F"), green: hex("#5D8F57"), wood: hex("#8A6239"), glass: hex("#9FD8D1"),
    gold: hex("#F2C06B"), cream: hex("#F4F1E9"), red: hex("#E5322D"), solar: hex("#27405A"),
  };
  // 1x1 neutral fallbacks until the real textures arrive
  const grey = new THREE.DataTexture(new Uint8Array([128, 128, 128, 128]), 1, 1);
  grey.needsUpdate = true;
  const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  black.needsUpdate = true;

  /* ---------------- per-building state texture (cap x 3, RGBA float) ---------------- */
  let cap = 0;
  let stateArr = new Float32Array(4 * 3);
  let stateTex = new THREE.DataTexture(stateArr, 1, 3, THREE.RGBAFormat, THREE.FloatType);
  stateTex.magFilter = stateTex.minFilter = THREE.NearestFilter;

  const mat = new THREE.ShaderMaterial({
    vertexShader: STORE_VERT,
    fragmentShader: STORE_FRAG,
    transparent: true,
    depthWrite: true,
    side: THREE.FrontSide,
    uniforms: {
      ...U0.season,
      uState: { value: stateTex },
      uTime: U0.uTime,
      uGain: U0.uGain,
      uReveal: U0.uReveal,
      uLift: U0.uLift,
      uFocus: U0.uFocus,
      uCutIdx: U0.uCutIdx,
      uCutY: U0.uCutY,
      uFocusDist: U0.uFocusDist,
      uLod: { value: new THREE.Vector2(opts.lod.mid, opts.lod.near) },
      uDetail: { value: opts.tier >= 2 ? 1 : 0 },
      uK: { value: k },
      uOutline: { value: new THREE.Color("#F4F1E9") },
      uGold: { value: new THREE.Color("#F2C06B") },
      uActive: { value: new THREE.Color("#72C6BD") },
      uCanvas: { value: new THREE.Color("#10151D") },
      uShadow: { value: new THREE.Color("#566675") },
      uTex: { value: grey as THREE.Texture },
      uArt: { value: black as THREE.Texture },
      uArtGrid: { value: new THREE.Vector2(ART_COLS, 1) },
      uSign: U0.uSign,
      uSignGrid: { value: new THREE.Vector2(2, 1) },
      uSignOn: { value: 0 },
      uExtra: { value: black as THREE.Texture },
      uDayLight: U0.uDayLight,
      uSunDir: U0.uSunDir,
      uSunCol: U0.uSunCol,
      uAmbCol: U0.uAmbCol,
    },
  });

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  boxGeo.setAttribute("aCyl", new THREE.Float32BufferAttribute(new Float32Array(boxGeo.attributes.position.count), 1));
  const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, opts.tier >= 2 ? 16 : 10, 1, false);
  cylGeo.setAttribute("aCyl", new THREE.Float32BufferAttribute(new Float32Array(cylGeo.attributes.position.count).fill(1), 1));

  type Layer = { mesh: THREE.InstancedMesh; part: THREE.InstancedBufferAttribute; col: THREE.InstancedBufferAttribute; slot: THREE.InstancedBufferAttribute; per: number; used: Uint16Array; n: number };
  let box: Layer | null = null;
  let cyl: Layer | null = null;
  function mkLayer(geo: THREE.BufferGeometry, per: number, name: string, old: Layer | null): Layer {
    const count = cap * per;
    const g = geo.clone();
    const part = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    const col = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    const slot = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
    for (const a of [part, col, slot]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aPart", part);
    g.setAttribute("aCol", col);
    g.setAttribute("aSlot", slot);
    const mesh = new THREE.InstancedMesh(g, mat, count);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    (mesh.instanceMatrix.array as Float32Array).fill(0);
    const used = new Uint16Array(cap);
    if (old) {
      // keep what was written (capacity grows by whole buildings: same per-slot layout)
      (mesh.instanceMatrix.array as Float32Array).set(old.mesh.instanceMatrix.array as Float32Array);
      (part.array as Float32Array).set(old.part.array as Float32Array);
      (col.array as Float32Array).set(old.col.array as Float32Array);
      (slot.array as Float32Array).set(old.slot.array as Float32Array);
      used.set(old.used);
      old.mesh.removeFromParent();
      old.mesh.geometry.dispose();
      old.mesh.dispose();
    }
    mesh.count = count;
    return { mesh, part, col, slot, per, used, n: 0 };
  }

  function ensure(n: number): THREE.Object3D[] {
    if (n <= cap && box && cyl) return [box.mesh, cyl.mesh];
    const oldCap = cap;
    cap = n;
    const ns = new Float32Array(cap * 4 * 3);
    // re-pack the 3 rows at the new width
    for (let r = 0; r < 3; r++) ns.set(stateArr.subarray(r * oldCap * 4, (r + 1) * oldCap * 4), r * cap * 4);
    stateArr = ns;
    stateTex.dispose();
    stateTex = new THREE.DataTexture(stateArr, cap, 3, THREE.RGBAFormat, THREE.FloatType);
    stateTex.magFilter = stateTex.minFilter = THREE.NearestFilter;
    stateTex.needsUpdate = true;
    mat.uniforms.uState.value = stateTex;
    box = mkLayer(boxGeo, MAX_BOX, "holo-blocks:storefronts", box);
    cyl = mkLayer(cylGeo, MAX_CYL, "holo-blocks:storefront-cyl", cyl);
    lo = 0;
    hi = cap - 1;
    return [box.mesh, cyl.mesh];
  }

  /* ---------------- the sink: writes parts of the current building ---------------- */
  let curSlot = 0;
  let bx = 0, by = 0, bz = 0;
  function put(L: Layer, mat: number, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, rx: number, p1: number, p2: number, p3: number, c: RGB, detail: number) {
    if (L.n >= L.per) return;
    const i = curSlot * L.per + L.n++;
    const e = L.mesh.instanceMatrix.array as Float32Array;
    const o = i * 16;
    const cs = Math.cos(rx), sn = Math.sin(rx);
    e[o] = sx; e[o + 1] = 0; e[o + 2] = 0; e[o + 3] = 0;
    e[o + 4] = 0; e[o + 5] = sy * cs; e[o + 6] = sy * sn; e[o + 7] = 0;
    e[o + 8] = 0; e[o + 9] = -sz * sn; e[o + 10] = sz * cs; e[o + 11] = 0;
    e[o + 12] = bx + cx; e[o + 13] = by + cy; e[o + 14] = bz + cz; e[o + 15] = 1;
    const pa = L.part.array as Float32Array;
    pa[i * 4] = mat; pa[i * 4 + 1] = p1; pa[i * 4 + 2] = p2; pa[i * 4 + 3] = p3;
    const ca = L.col.array as Float32Array;
    ca[i * 4] = c.r; ca[i * 4 + 1] = c.g; ca[i * 4 + 2] = c.b; ca[i * 4 + 3] = detail;
    (L.slot.array as Float32Array)[i] = curSlot;
  }
  const sink: PartSink = {
    box(m, cx, cy, cz, sx, sy, sz, rx, p1, p2, p3, c, d) {
      if (box) put(box, m, cx, cy, cz, sx, sy, sz, rx, p1, p2, p3, c, d);
    },
    cyl(m, cx, cy, cz, dm, sy, rx, p1, p2, taper, c, d) {
      if (cyl) put(cyl, m, cx, cy, cz, dm, sy, dm, rx, p1, p2, taper, c, d);
    },
  };
  function finish(L: Layer) {
    const e = L.mesh.instanceMatrix.array as Float32Array;
    const prev = L.used[curSlot];
    for (let j = L.n; j < prev; j++) e.fill(0, (curSlot * L.per + j) * 16, (curSlot * L.per + j + 1) * 16);
    L.used[curSlot] = L.n;
    L.n = 0;
  }

  let lo = Infinity;
  let hi = -1;
  let stateDirty = false;
  const pal: Pal = { wall: { r: 0, g: 0, b: 0 }, trim: { r: 0, g: 0, b: 0 }, brand: { r: 0, g: 0, b: 0 }, accent: { r: 0, g: 0, b: 0 } };
  const tmpC = new THREE.Color();
  const setRGB = (o: RGB, h: string) => {
    tmpC.set(h);
    o.r = tmpC.r; o.g = tmpC.g; o.b = tmpC.b;
  };

  /** (re)write a building's parts. Call on create, vote growth frames and restyles only. */
  function shape(slot: number, spec: StoreSpec, x: number, y: number, z: number, w: number, d: number, h: number, crownH: number) {
    if (!box || !cyl || slot >= cap) return;
    curSlot = slot;
    bx = x; by = y; bz = z;
    setRGB(pal.wall, spec.wallHex);
    setRGB(pal.trim, spec.trimHex);
    setRGB(pal.brand, spec.brandHex);
    setRGB(pal.accent, spec.accentHex);
    writeStore(sink, spec, pal, C, w, d, h, crownH, k);
    finish(box);
    finish(cyl);
    lo = Math.min(lo, slot);
    hi = Math.max(hi, slot);
  }
  function clear(slot: number) {
    if (!box || !cyl || slot >= cap) return;
    curSlot = slot;
    finish(box);
    finish(cyl);
    lo = Math.min(lo, slot);
    hi = Math.max(hi, slot);
    state(slot, 0, 0, 0, 0, 0, 0, 0, 1);
  }
  function state(slot: number, hover: number, build: number, gold: number, dim: number, ghost: number, flash: number, baseY: number, topH: number) {
    if (slot >= cap) return;
    const a = stateArr;
    let o = slot * 4;
    if (a[o] !== hover || a[o + 1] !== build || a[o + 2] !== gold || a[o + 3] !== dim) {
      a[o] = hover; a[o + 1] = build; a[o + 2] = gold; a[o + 3] = dim;
      stateDirty = true;
    }
    o = (cap + slot) * 4;
    if (a[o] !== ghost || a[o + 1] !== flash || a[o + 2] !== baseY || a[o + 3] !== topH) {
      a[o] = ghost; a[o + 1] = flash; a[o + 2] = baseY; a[o + 3] = topH;
      stateDirty = true;
    }
    o = (2 * cap + slot) * 4;
    const art = artReady[slot] ? 1 : 0;
    if (a[o] !== art || a[o + 2] !== slot) {
      a[o] = art; a[o + 2] = slot;
      stateDirty = true;
    }
  }
  function flush() {
    if (stateDirty) {
      stateTex.needsUpdate = true;
      stateDirty = false;
    }
    if (hi < lo || !box || !cyl) return;
    upload(box);
    upload(cyl);
    lo = Infinity;
    hi = -1;
  }
  /** upload only the dirty buildings' slots (no allocations: runs every frame of a vote-growth animation) */
  function upload(L: Layer) {
    const a0 = lo * L.per;
    const n = (hi - lo + 1) * L.per;
    range(L.mesh.instanceMatrix, a0, n, 16);
    range(L.part, a0, n, 4);
    range(L.col, a0, n, 4);
    range(L.slot, a0, n, 1);
  }
  /** one reusable range object per attribute (addUpdateRange would allocate one per call) */
  const ranges = new WeakMap<THREE.BufferAttribute, { start: number; count: number }>();
  function range(attr: THREE.BufferAttribute, a0: number, n: number, sz: number) {
    let r = ranges.get(attr);
    if (!r) ranges.set(attr, (r = { start: 0, count: 0 }));
    r.start = a0 * sz;
    r.count = n * sz;
    attr.updateRanges.length = 0;
    attr.updateRanges.push(r);
    attr.needsUpdate = true;
  }

  /* ---------------- textures ---------------- */
  let detailLoaded = false;
  function loadDetail() {
    if (detailLoaded || typeof document === "undefined") return;
    detailLoaded = true;
    new THREE.TextureLoader().load(DETAIL_URL, (t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = THREE.NoColorSpace;
      t.anisotropy = 4;
      mat.uniforms.uTex.value = t;
      onTexture?.();
    });
  }
  // extras atlas: 2 x 8 slots of 256 x 64, white caps on black (R = mask)
  let extraTex: THREE.CanvasTexture | null = null;
  function drawExtras() {
    if (extraTex || typeof document === "undefined") return;
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 512;
    const g = cv.getContext("2d");
    if (!g) return;
    g.fillStyle = "#000";
    g.fillRect(0, 0, 512, 512);
    const css = getComputedStyle(document.documentElement);
    const mono = (css.getPropertyValue("--font-holo-mono") || "").trim();
    const fam = `${mono ? mono + ", " : ""}"JetBrains Mono", ui-monospace, monospace`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    EXTRA_TEXT.forEach((t, i) => {
      const x = (i % 2) * 256;
      const y = Math.floor(i / 2) * 64;
      g.strokeStyle = "#fff";
      g.lineWidth = 4;
      g.strokeRect(x + 6, y + 6, 244, 52);
      let size = 36;
      g.font = `800 ${size}px ${fam}`;
      while (g.measureText(t).width > 220 && size > 14) g.font = `800 ${(size -= 2)}px ${fam}`;
      g.fillStyle = "#fff";
      g.fillText(t, x + 128, y + 33);
    });
    extraTex = new THREE.CanvasTexture(cv);
    extraTex.colorSpace = THREE.NoColorSpace;
    extraTex.anisotropy = 4;
    mat.uniforms.uExtra.value = extraTex;
  }

  // room art atlas: lazily loaded thumbnails, cropped 2:1 around the room's centre
  let artCanvas: HTMLCanvasElement | null = null;
  let artTex: THREE.CanvasTexture | null = null;
  let artReady = new Uint8Array(0);
  const artSrc = new Map<number, string>();
  let artWanted = false;
  let artTimer = 0;
  let onTexture: (() => void) | null = null;
  function artLayout() {
    const rows = Math.max(1, Math.ceil(cap / ART_COLS));
    return { rows, w: ART_COLS * ART_W, h: rows * ART_H };
  }
  function setArt(slot: number, url: string | null) {
    if (artReady.length < cap) {
      const n = new Uint8Array(cap);
      n.set(artReady);
      artReady = n;
    }
    if (!url) {
      artSrc.delete(slot);
      artReady[slot] = 0;
      return;
    }
    if (artSrc.get(slot) === url) return;
    artSrc.set(slot, url);
    artReady[slot] = 0;
    if (artWanted) loadArt(slot, url);
  }
  function loadArt(slot: number, url: string) {
    if (typeof Image === "undefined") return;
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      if (artSrc.get(slot) !== url) return;
      const L = artLayout();
      if (!artCanvas) artCanvas = document.createElement("canvas");
      if (artCanvas.width !== L.w || artCanvas.height !== L.h) {
        // resize keeps nothing: redraw everything already loaded on the next pass
        artCanvas.width = L.w;
        artCanvas.height = L.h;
        artReady.fill(0);
        artTex?.dispose();
        artTex = null;
        for (const [s, u] of artSrc) if (s !== slot) loadArt(s, u);
      }
      const g = artCanvas.getContext("2d");
      if (!g) return;
      const sx = (slot % ART_COLS) * ART_W;
      const sy = Math.floor(slot / ART_COLS) * ART_H;
      // the room is a 2:1 floor diamond in the middle of a square canvas: crop its central band
      const iw = img.naturalWidth || 256;
      const ih = img.naturalHeight || 256;
      g.drawImage(img, iw * 0.08, ih * 0.27, iw * 0.84, ih * 0.42, sx, sy, ART_W, ART_H);
      artReady[slot] = 1;
      mat.uniforms.uArtGrid.value.set(ART_COLS, L.rows);
      if (!artTimer)
        artTimer = setTimeout(() => {
          artTimer = 0;
          if (!artCanvas) return;
          if (!artTex) {
            artTex = new THREE.CanvasTexture(artCanvas);
            artTex.colorSpace = THREE.SRGBColorSpace;
            artTex.anisotropy = 4;
            mat.uniforms.uArt.value = artTex;
          }
          artTex.needsUpdate = true;
          // state row 2 picks the ready flags up on the next state() write
          for (let s = 0; s < cap; s++) {
            const o = (2 * cap + s) * 4;
            if (stateArr[o] !== artReady[s]) {
              stateArr[o] = artReady[s];
              stateDirty = true;
            }
          }
          onTexture?.();
        }, 200) as unknown as number;
    };
    img.src = url;
  }
  /** start loading the display-window art (first mid zoom / room view): never on the first frame's critical path */
  function wantArt() {
    if (artWanted) return;
    artWanted = true;
    for (const [s, u] of artSrc) loadArt(s, u);
  }

  return {
    ensure,
    shape,
    clear,
    state,
    flush,
    setArt,
    wantArt,
    /** textures that are not needed for the first frame (detail atlas, extras) */
    warm() {
      loadDetail();
      drawExtras();
    },
    onTexture(cb: () => void) {
      onTexture = cb;
    },
    setSignAtlas(cols: number, rows: number, ready: boolean) {
      mat.uniforms.uSignGrid.value.set(cols, rows);
      mat.uniforms.uSignOn.value = ready ? 1 : 0;
    },
    setTier(t: number) {
      mat.uniforms.uDetail.value = t >= 2 ? 1 : 0;
    },
    get capacity() {
      return cap;
    },
    material: mat,
    dispose() {
      if (artTimer) clearTimeout(artTimer);
      for (const L of [box, cyl]) {
        if (!L) continue;
        L.mesh.removeFromParent();
        L.mesh.geometry.dispose();
        L.mesh.dispose();
      }
      boxGeo.dispose();
      cylGeo.dispose();
      stateTex.dispose();
      grey.dispose();
      black.dispose();
      extraTex?.dispose();
      artTex?.dispose();
      (mat.uniforms.uTex.value as THREE.Texture | null)?.dispose?.();
      mat.dispose();
    },
  };
}

export type Storefronts = ReturnType<typeof createStorefronts>;

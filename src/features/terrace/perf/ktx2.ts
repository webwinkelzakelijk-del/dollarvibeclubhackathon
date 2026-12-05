import * as THREE from "three";
import type { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

/**
 * T-8 — GPU-native textures: KTX2 / Basis Universal, transcoded in a worker to whatever the GPU samples
 * natively (BC7 / BC1-3 on desktop, ASTC / ETC2 on phones) and kept COMPRESSED in VRAM (4-8x less than RGBA8).
 *
 *   setKtx2Renderer(renderer);                       // once, when the renderer exists (shell)
 *   const ok = await loadKtx2Into(texture, "/city3d/textures/floorStone_albedo.ktx2");
 *
 * loadKtx2Into fills an EXISTING THREE.Texture in place (materials keep their reference), so a library can
 * hand out textures synchronously and decide KTX2 vs WebP later. false = no renderer yet, no KTX2 support,
 * 404, or `?ktx2=0`: the caller loads its WebP instead. The transcoder is served from /basis/r181/
 * (immutable cache headers, next.config.ts).
 */
export const BASIS_PATH = "/basis/r181/";

let renderer: THREE.WebGLRenderer | null = null;
let loaderP: Promise<KTX2Loader | null> | null = null;

export function setKtx2Renderer(r: THREE.WebGLRenderer | null) {
  renderer = r;
}

export function ktx2Enabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return new URLSearchParams(window.location.search).get("ktx2") !== "0";
  } catch {
    return true;
  }
}

function getLoader(): Promise<KTX2Loader | null> {
  if (!renderer) return Promise.resolve(null);
  const r = renderer;
  loaderP ??= import("three/examples/jsm/loaders/KTX2Loader.js")
    .then(({ KTX2Loader }) => {
      const l = new KTX2Loader();
      l.setTranscoderPath(BASIS_PATH);
      l.setWorkerLimit(2);
      l.detectSupport(r);
      return l;
    })
    .catch((e) => {
      console.warn("[ktx2] loader unavailable, using WebP", e);
      return null;
    });
  return loaderP;
}

export async function loadKtx2Into(target: THREE.Texture, url: string): Promise<boolean> {
  if (!ktx2Enabled()) return false;
  const l = await getLoader();
  if (!l) return false;
  try {
    const c = (await l.loadAsync(url)) as THREE.CompressedTexture;
    const t = target as THREE.Texture & { isCompressedTexture?: boolean };
    t.isCompressedTexture = true; // the renderer uploads mipmaps[] with compressedTexImage2D
    t.image = c.image;
    t.mipmaps = c.mipmaps as unknown as THREE.Texture["mipmaps"];
    t.format = c.format;
    t.type = c.type;
    t.minFilter = c.minFilter;
    t.magFilter = c.magFilter;
    t.generateMipmaps = false;
    t.flipY = false; // the encoder already flipped the rows (scripts/perf/ktx2.mjs isYFlip)
    t.premultiplyAlpha = c.premultiplyAlpha;
    // colorSpace: the caller's (sRGB albedo / linear data) = the file's transfer function
    t.needsUpdate = true;
    return true;
  } catch {
    return false;
  }
}

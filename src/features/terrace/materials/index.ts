/**
 * T-7 — realistic mall materials + lighting. One import for T-1 / T-2 / T-4 / T-5:
 *
 *   import { getMallMaterials, boxUV, applyMallLighting } from "@/features/terrace/materials";
 *
 * Textures: public/city3d/textures/*.webp (CC0 ambientCG, built by art/textures/{fetch.mjs,process.py}).
 */
export { getMallMaterials, onMallTextureLoad, preloadMallTextures, withTiling, METERS_PER_UNIT, MALL_TEXTURE_SETS, TEXTURE_BASE } from "./library";
export type { MallMaterials, MallQuality, MallTextureSet } from "./library";
export { boxUV, planarUV, meshBoxUV } from "./uv";
export type { BoxUVOptions } from "./uv";
export { applyMallLighting } from "./lighting";
export type { MallLighting, MallLightingOptions } from "./lighting";
export { MallParts, mallGlass, ROUTE as MALL_ROUTE } from "./mall-structure";
export type { MallSurface } from "./mall-structure";

/**
 * R-2 — CUSTOMISATION LIBRARY public API (see ./README.md).
 *   spec      BrandSpaceSpecSchema (zod, v1) — stored at profile.space.room
 *   catalog   59 procedural items in 10 categories (metadata)
 *   themes    12 palette-safe themes + 5 lighting presets
 *   presets   6 one-click presets, seeds for the brief brands, effectiveSpec()
 *   build     buildBrandSpace(spec, opts) -> one THREE.Group, <= 6 draw calls (three.js; client only)
 */
export * from "./spec";
export * from "./catalog";
export * from "./themes";
export * from "./presets";
export { buildBrandSpace, itemMatrix, clampItem, DOOR_W, DOOR_H, type BrandSpace, type BrandSpaceOptions, type SpaceHit, type MediaSlot } from "./build";

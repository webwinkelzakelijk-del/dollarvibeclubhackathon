/**
 * T-8 performance helpers for the terrace mall (three.js r181). See scripts/perf/README.md for the budget
 * and the measurement harness.
 *
 *   import { batchStatic, bakeShadows, markShadowsDirty, watchShadowCasters } from "@/features/terrace/perf";
 *
 * batchStatic is a generic tool for OTHER layers: never point it at vt-city/storefronts (T-2 merges that layer
 * at the source in its StoreBatcher; re-merging its hidden meshes would double the geometry).
 */
export { batchStatic, type StaticBatch, type BatchOptions } from "./batch";
export { bakeShadows, markShadowsDirty, watchShadowCasters, type ShadowBaker } from "./shadows";
export { activeTier, detectTier, gpuName, qualityOf, setActiveTier, TIERS, TIER_ORDER, type Tier, type TierSettings } from "./tiers";
export { createGovernor, type Governor } from "./governor";

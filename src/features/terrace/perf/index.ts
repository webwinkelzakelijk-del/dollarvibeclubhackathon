/**
 * T-8 performance helpers for the terrace mall (three.js r181). See scripts/perf/README.md for the budget
 * and the measurement harness.
 *
 *   import { batchStatic, bakeShadows, markShadowsDirty } from "@/features/terrace/perf";
 */
export { batchStatic, type StaticBatch, type BatchOptions } from "./batch";
export { bakeShadows, markShadowsDirty, type ShadowBaker } from "./shadows";

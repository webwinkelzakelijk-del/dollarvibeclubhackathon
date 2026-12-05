/**
 * T-5 — the dome's MASSIVE ENTRANCE. T-1 mounts it next to its dome:
 *
 *   import { mountEntrance } from "@/features/terrace/dome";
 *   const entrance = mountEntrance(scene, terraceDome(rooms), { quality, daylight });
 *
 * See entrance.ts for the handle (hit target, openDoors, anchor, setReveal, update, dispose).
 */
export { mountEntrance } from "./entrance";
export type { DomeInfo, EntranceAnchor, EntranceHandle, EntranceOptions } from "./entrance";
export type { Poster } from "./details";

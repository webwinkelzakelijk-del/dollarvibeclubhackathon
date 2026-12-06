/**
 * H-2 map engine — public API.
 *   import { createHoloMap } from "@/features/holo/map";
 *   const map = createHoloMap(canvas, { rooms, tier, reducedMotion, width, height, startAt });
 *   const blocks = mountBlocks(map.layer("blocks"), ...);   // H-3
 *   await map.reveal();                                       // entry tile assembly
 * Contract: src/components/world/holo/contract.ts (HoloMap). Extras: shared uniforms + HOLO_COMMON glsl,
 * pickGround, setRaycaster, worldToScreen, setRooms, setFilter.
 */
export { createHoloMap, createHoloMap as mountHoloMap, type HoloMapExtra } from "./engine";
export { CELL, MAP_HALF, cellCenter, worldToCell } from "./district";
export { HOLO_COMMON, TILE, createSharedUniforms, type SharedUniforms } from "./shaders";
export { DEFAULT_DIST, MIN_DIST, MAX_DIST } from "./camera";
export { projectHome, HOME_FOV } from "./home";
export { buildingBox, hubBox } from "../blocks/layout";
export { brandLayout, brandPosition, brandSectors } from "../blocks/layout";

/**
 * The ONE place the holo host points at each lane's module (H-5 swaps a stand-in for the lane's real export
 * when it lands). Everything here is dynamically imported so the 2D fallback never downloads three.js.
 */
import type { HoloMap, HoloMapOptions, HostBlocks, HostBlocksOptions } from "./contract";

export async function loadMap(): Promise<(canvas: HTMLCanvasElement, o: HoloMapOptions) => HoloMap | Promise<HoloMap>> {
  const m = await import("@/features/holo/map"); // H-2 (stand-in: ./stub-map)
  return m.createHoloMap;
}

export async function loadBlocks(): Promise<(root: import("three").Group, o: HostBlocksOptions) => HostBlocks> {
  const m = await import("@/features/holo/blocks"); // H-3 (stand-in: ./stub-blocks)
  return m.mountBlocks;
}

/** which pieces are still stand-ins (shown in the debug line, ?debug=1) */
export const STANDINS = { map: false, blocks: false, boot: false, howto: false, hud: false };

/** C-3: the room transition wraps the blocks handle (focus = fly -> open the building -> dive into the room) */
export async function loadRoom() {
  const m = await import("@/features/holo/room");
  return m.withRoom;
}

/** C-8: the cloud layer you zoom through (tiers 2+; one draw call, only above the layer base) */
export async function loadClouds() {
  const m = await import("@/features/holo/clouds");
  return m.mountClouds;
}

/** R-1: the walk-in brand space wraps the room handle (STEP INSIDE from the first room view) */
export async function loadSpace() {
  const m = await import("@/features/holo/space3d");
  return m.withSpace;
}

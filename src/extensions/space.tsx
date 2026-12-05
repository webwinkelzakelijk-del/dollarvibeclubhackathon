"use client";
import type { WorldExtension } from "./types";
import { InteriorSlot, TileFallbackSlot } from "@/features/space/interior/slots";

/**
 * Lane N - space editor: brands customise their plot, screens, interior hotspots, atmosphere, custom 3D model.
 * OWNER: Lane N. Components in src/features/space/**.
 *  - InteriorOverlay: the brand's hotspots (product / link / video / lead / info), ambient effect and
 *    music button over the room interior. Lazy chunk, loads only inside a room that has a space.
 *  - TileOverlay: the same layer for the entered room while the host build has no InteriorOverlay yet.
 * The editor itself is /dashboard/space; the exterior (placements, screens) is drawn by Lane K's
 * city scene with buildAsset/placementTransform from src/features/space/three/.
 */
export const extension: WorldExtension = {
  id: "space",
  InteriorOverlay: InteriorSlot,
  TileOverlay: TileFallbackSlot,
};

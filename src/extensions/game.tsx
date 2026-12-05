"use client";
import type { WorldExtension } from "./types";

/**
 * Lane F - game layer: avatars, walking visitors, day/night, Tribe Passport, minimap
 * OWNER: this lane. Fill in the slots you need (see ./types.ts). Put components in src/features/game/**.
 */
export const extension: WorldExtension = {
  id: "game",
};

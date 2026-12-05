"use client";
import type { WorldExtension } from "./types";
import { ActorsLayer } from "@/features/game/ActorsLayer";
import { ScreenOverlay } from "@/features/game/ScreenOverlay";
import { TileOverlay } from "@/features/game/TileOverlay";
import { Hud } from "@/features/game/Hud";

/**
 * Lane F - game layer: avatars, walking visitors, ambient residents, day/night, Tribe Passport, minimap.
 * Components live in src/features/game/**. Controls are documented in docs/game.md.
 */
export const extension: WorldExtension = {
  id: "game",
  ActorsLayer,
  TileOverlay,
  ScreenOverlay,
  Hud,
  hudDock: "bottom-right",
};
